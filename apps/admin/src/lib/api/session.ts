// The signed-in admin (spec §15): the access token in memory, the refresh token in sessionStorage (closing the tab
// signs out), one shared refresh when the access token runs out, and sign-out when the refresh is refused.
import type { TokensOut } from '@todago/contracts'
import { ApiFailure, call, type Method } from './http.ts'

export interface Tokens {
  accessToken: string
  refreshToken: string
}
export interface TokenStore {
  loadRefresh(): string | null
  save(t: Tokens | null): void
}

export const REFRESH_KEY = 'todago.admin.refresh'

/** Keeps only the refresh token, and only for this tab. */
export function sessionTokenStore(storage: Storage = sessionStorage): TokenStore {
  return {
    loadRefresh: () => storage.getItem(REFRESH_KEY),
    save: (t) => (t ? storage.setItem(REFRESH_KEY, t.refreshToken) : storage.removeItem(REFRESH_KEY)),
  }
}

export interface Session {
  request<T>(method: Method, path: string, body?: unknown, opts?: { auth?: boolean }): Promise<T>
  signIn(t: Pick<TokensOut, 'accessToken' | 'refreshToken'>): Promise<void>
  signOut(): Promise<void>
  /** Signs back in from the stored refresh token, once; null when there is none or it was refused. */
  restore(): Promise<Tokens | null>
  current(): Tokens | null
  subscribe(fn: () => void): () => void
}

export function createSession(store: TokenStore, fetchImpl: typeof fetch, base: string): Session {
  let tokens: Tokens | null = null
  let refreshing: Promise<Tokens | null> | null = null
  const listeners = new Set<() => void>()

  function set(t: Tokens | null) {
    tokens = t
    store.save(t)
    listeners.forEach((fn) => fn())
  }

  /** One refresh at a time; everyone who needs it waits for the same one. Null means signed out. */
  function refresh(rt: string | undefined): Promise<Tokens | null> {
    refreshing ??= (async () => {
      if (!rt) return null
      try {
        const out = await call<TokensOut>(fetchImpl, base, 'POST', '/v1/auth/refresh', { refreshToken: rt }, null)
        set({ accessToken: out.accessToken, refreshToken: out.refreshToken })
        return tokens
      } catch (err) {
        // A dropped connection is not a refused refresh: keep the session and let the caller see `network`.
        if (err instanceof ApiFailure && err.code === 'network') throw err
        set(null)
        return null
      }
    })().finally(() => (refreshing = null))
    return refreshing
  }

  return {
    async request<T>(method: Method, path: string, body?: unknown, opts: { auth?: boolean } = {}): Promise<T> {
      const auth = opts.auth ?? true
      const used = auth ? (tokens?.accessToken ?? null) : null
      try {
        return await call<T>(fetchImpl, base, method, path, body, used)
      } catch (err) {
        if (!(auth && err instanceof ApiFailure && err.status === 401 && err.code === 'unauthenticated' && tokens)) throw err
        // Another call may have refreshed already while this one was in flight.
        const fresh = tokens.accessToken !== used ? tokens : await refresh(tokens.refreshToken)
        if (!fresh) throw new ApiFailure(401, 'signed_out')
        return call<T>(fetchImpl, base, method, path, body, fresh.accessToken)
      }
    },
    signIn: async (t) => set({ accessToken: t.accessToken, refreshToken: t.refreshToken }),
    signOut: async () => set(null),
    async restore() {
      const rt = store.loadRefresh()
      if (!rt) return null
      return refresh(rt).catch(() => null)
    },
    current: () => tokens,
    subscribe(fn) {
      listeners.add(fn)
      return () => void listeners.delete(fn)
    },
  }
}
