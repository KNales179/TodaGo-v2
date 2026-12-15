// The API and the signed-in admin, given to every page through context so tests can pass fakes.
import type { MeOut, TokensOut } from '@todago/contracts'
import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Api } from '../lib/api/client.ts'
import { ApiFailure } from '../lib/api/http.ts'
import type { Session } from '../lib/api/session.ts'
import { isStaff } from '../lib/auth.logic.ts'

export const ApiContext = createContext<Api | null>(null)

export function useApi(): Api {
  const api = useContext(ApiContext)
  if (!api) throw new Error('useApi outside ApiContext')
  return api
}

export interface AuthState {
  status: 'loading' | 'out' | 'in'
  me: MeOut | null
  /** Saves the tokens from the second step and loads the admin; throws `not_staff` for any other account. */
  signIn(t: Pick<TokensOut, 'accessToken' | 'refreshToken'>): Promise<void>
  signOut(): Promise<void>
  /** The server never answered the wake-up call. */
  offline: boolean
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const a = useContext(AuthContext)
  if (!a) throw new Error('useAuth outside AuthContext')
  return a
}

/** Restores the tab's session on open, follows sign-outs (a refused refresh), and clears cached data on sign-out. */
export function AuthProvider({ api, session, offline, children }: { api: Api; session: Session; offline: boolean; children: ReactNode }) {
  const qc = useQueryClient()
  const [status, setStatus] = useState<AuthState['status']>('loading')
  const [me, setMe] = useState<MeOut | null>(null)

  const load = useCallback(async () => {
    const who = await api.me()
    if (!isStaff(who.account.roles)) {
      await session.signOut()
      throw new ApiFailure(403, 'not_staff')
    }
    setMe(who)
    setStatus('in')
  }, [api, session])

  useEffect(() => {
    let live = true
    void (async () => {
      const t = await session.restore()
      if (!live) return
      if (!t) return setStatus('out')
      await load().catch(() => live && setStatus('out'))
    })()
    return () => {
      live = false
    }
  }, [session, load])

  useEffect(
    () =>
      session.subscribe(() => {
        if (!session.current()) {
          setMe(null)
          setStatus('out')
          qc.clear()
        }
      }),
    [session, qc],
  )

  const value = useMemo<AuthState>(
    () => ({
      status,
      me,
      offline,
      signIn: async (t) => {
        await session.signIn(t)
        await load()
      },
      signOut: async () => {
        const rt = session.current()?.refreshToken
        if (rt) void api.logout(rt).catch(() => {})
        await session.signOut()
      },
    }),
    [status, me, offline, session, load, api],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
