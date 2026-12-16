// The signed-in session (spec §14): tokens in a store, one shared refresh when an access token runs out,
// and sign-out when the refresh is refused.
import type { TokensOut } from '@todago/contracts'
import { ApiFailure, call, type Method } from './http.ts'

export interface Tokens {
  accessToken: string
  refreshToken: string
}
export interface TokenStore {
  load(): Promise<Tokens | null>
  save(t: Tokens | null): Promise<void>
}

export function memoryTokenStore(initial: Tokens | null): TokenStore {
  let t = initial
  return { load: async () => t, save: async (v) => void (t = v) }
}

export interface Session {
  request<T>(method: Method, path: string, body?: unknown, opts?: { auth?: boolean }): Promise<T>
  signIn(t: TokensOut): Promise<void>
  signOut(): Promise<void>
  restore(): Promise<Tokens | null>
  current(): Tokens | null
  subscribe(fn: () => void): () => void
}

/**
 * Calls fn when a signed-in session becomes signed out. Opening with no saved session is not a sign-out: restore()
 * tells listeners either way, and navigating then (while the intro stands in for the screens) remounted the app.
 */
export function watchSignOut(session: Pick<Session, 'current' | 'subscribe'>, fn: () => void): () => void {
  let signedIn = !!session.current()
  return session.subscribe(() => {
    const now = !!session.current()
    if (signedIn && !now) fn()
    signedIn = now
  })
}

export function createSession(store: TokenStore, fetchImpl: typeof fetch, base: string): Session {
  let tokens: Tokens | null = null
  let refreshing: Promise<Tokens | null> | null = null
  const listeners = new Set<() => void>()
  const tell = () => listeners.forEach((fn) => fn())

  async function set(t: Tokens | null) {
    tokens = t
    await store.save(t)
    tell()
  }

  /** One refresh at a time; everyone who needs it waits for the same one. Null means signed out. */
  function refresh(): Promise<Tokens | null> {
    refreshing ??= (async () => {
      const rt = tokens?.refreshToken
      if (!rt) return null
      try {
        const out = await call<TokensOut>(fetchImpl, base, 'POST', '/v1/auth/refresh', { refreshToken: rt }, null)
        await set({ accessToken: out.accessToken, refreshToken: out.refreshToken })
        return tokens
      } catch (err) {
        // A dropped connection is not a refused refresh: keep the session and let the caller see `network`.
        if (err instanceof ApiFailure && err.code === 'network') throw err
        await set(null)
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
        const fresh = tokens.accessToken !== used ? tokens : await refresh()
        if (!fresh) throw new ApiFailure(401, 'signed_out')
        return call<T>(fetchImpl, base, method, path, body, fresh.accessToken)
      }
    },
    signIn: (t) => set({ accessToken: t.accessToken, refreshToken: t.refreshToken }),
    signOut: () => set(null),
    async restore() {
      tokens = await store.load()
      tell()
      return tokens
    },
    current: () => tokens,
    subscribe(fn) {
      listeners.add(fn)
      return () => void listeners.delete(fn)
    },
  }
}
