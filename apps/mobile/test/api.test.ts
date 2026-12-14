import { describe, expect, it } from 'vitest'
import { ApiFailure } from '../src/lib/api/http.ts'
import { createSession, memoryTokenStore, type Tokens } from '../src/lib/api/session.ts'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const ACCOUNT = { id: 'a1', email: 'p@x.ph', roles: ['passenger'], status: 'active', suspendedUntil: null, emailVerified: true }

/** A fake API: access tokens "A<n>" are valid only for the current n; refresh tokens "R<n>" rotate. */
function fakeServer() {
  let n = 1
  const calls: { path: string; auth: string | null }[] = []
  let refreshes = 0
  let refreshFails = false
  const fetchImpl = async (url: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(url)).pathname
    const auth = new Headers(init?.headers).get('authorization')
    calls.push({ path, auth })
    if (path === '/v1/auth/refresh') {
      refreshes += 1
      await new Promise((r) => setTimeout(r, 5))
      const { refreshToken } = JSON.parse(String(init!.body))
      if (refreshFails || refreshToken !== `R${n}`) return json(401, { error: 'refresh_invalid' })
      n += 1
      return json(200, { accessToken: `A${n}`, refreshToken: `R${n}`, account: ACCOUNT })
    }
    if (auth !== `Bearer A${n}`) return json(401, { error: 'unauthenticated' })
    return json(200, { ok: true, path })
  }
  return {
    fetchImpl: fetchImpl as typeof fetch,
    calls,
    get refreshes() {
      return refreshes
    },
    expire: () => void (n += 0), // tokens below are seeded stale instead
    failRefresh: () => void (refreshFails = true),
  }
}

describe('session', () => {
  it('parallel calls that hit an expired token share one refresh and each retry once', async () => {
    const srv = fakeServer()
    const store = memoryTokenStore({ accessToken: 'A0', refreshToken: 'R1' }) // A0 is stale
    const s = createSession(store, srv.fetchImpl, 'http://api')
    await s.restore()
    const out = await Promise.all([s.request('GET', '/v1/me'), s.request('GET', '/v1/bookings/active'), s.request('GET', '/v1/driver/state')])
    expect(out.map((o: any) => o.path)).toEqual(['/v1/me', '/v1/bookings/active', '/v1/driver/state'])
    expect(srv.refreshes).toBe(1)
    expect(s.current()).toEqual({ accessToken: 'A2', refreshToken: 'R2' })
    expect(await store.load()).toEqual({ accessToken: 'A2', refreshToken: 'R2' })
  })

  it('a refresh that fails signs out and answers signed_out', async () => {
    const srv = fakeServer()
    srv.failRefresh()
    const store = memoryTokenStore({ accessToken: 'A0', refreshToken: 'R1' })
    const s = createSession(store, srv.fetchImpl, 'http://api')
    await s.restore()
    let seen: Tokens | null | undefined
    s.subscribe(() => (seen = s.current()))
    const err = await s.request('GET', '/v1/me').catch((e) => e)
    expect(err).toBeInstanceOf(ApiFailure)
    expect(err).toMatchObject({ status: 401, code: 'signed_out' })
    expect(s.current()).toBeNull()
    expect(seen).toBeNull()
    expect(await store.load()).toBeNull()
  })

  it('turns an error body into ApiFailure with its code and extra fields', async () => {
    const fetchImpl = (async () => json(409, { error: 'quote_used', quoteId: 'q1' })) as typeof fetch
    const s = createSession(memoryTokenStore(null), fetchImpl, 'http://api')
    const err = await s.request('POST', '/v1/bookings', {}).catch((e) => e)
    expect(err).toMatchObject({ status: 409, code: 'quote_used', extra: { quoteId: 'q1' } })
  })

  it('a dropped connection is code network', async () => {
    const fetchImpl = (async () => {
      throw new TypeError('Network request failed')
    }) as typeof fetch
    const s = createSession(memoryTokenStore(null), fetchImpl, 'http://api')
    await expect(s.request('GET', '/health', undefined, { auth: false })).rejects.toMatchObject({ status: 0, code: 'network' })
  })

  it('a non-JSON error (proxy page) is code internal with its status', async () => {
    const fetchImpl = (async () => new Response('<html>Bad gateway</html>', { status: 502 })) as typeof fetch
    const s = createSession(memoryTokenStore(null), fetchImpl, 'http://api')
    await expect(s.request('GET', '/v1/me')).rejects.toMatchObject({ status: 502, code: 'internal' })
  })

  it('auth:false sends no token; signIn stores tokens and tells subscribers', async () => {
    const srv = fakeServer()
    const store = memoryTokenStore(null)
    const s = createSession(store, srv.fetchImpl, 'http://api')
    let told = 0
    s.subscribe(() => (told += 1))
    await s.signIn({ accessToken: 'A1', refreshToken: 'R1', account: ACCOUNT as any })
    expect(told).toBe(1)
    await s.request('POST', '/v1/auth/login', { email: 'x' }, { auth: false }).catch(() => undefined)
    expect(srv.calls.at(-1)!.auth).toBeNull()
    await s.request('GET', '/v1/me')
    expect(srv.calls.at(-1)!.auth).toBe('Bearer A1')
    await s.signOut()
    expect(await store.load()).toBeNull()
  })
})

describe('api client', () => {
  it('builds each path, query and auth mode from its arguments', async () => {
    const { createApi } = await import('../src/lib/api/client.ts')
    const seen: unknown[][] = []
    const fake = { request: async (...a: unknown[]) => (seen.push(a), {}), current: () => ({ accessToken: 'A', refreshToken: 'R' }), signOut: async () => undefined } as any
    const api = createApi(fake)
    await api.history()
    await api.history('65a1b2c3d4e5f60718293a4b')
    await api.messages('b/1', 'm9')
    await api.earnings('2026-12-08', '2026-12-14')
    await api.login('p@x.ph', 'secret123')
    await api.logout()
    expect(seen.map((a) => `${a[0]} ${a[1]}`)).toEqual([
      'GET /v1/bookings/history',
      'GET /v1/bookings/history?before=65a1b2c3d4e5f60718293a4b',
      'GET /v1/bookings/b%2F1/messages?before=m9',
      'GET /v1/driver/earnings?from=2026-12-08&to=2026-12-14',
      'POST /v1/auth/login',
      'POST /v1/auth/logout',
    ])
    expect(seen[4]![3]).toEqual({ auth: false })
    expect(seen[5]![2]).toEqual({ refreshToken: 'R' })
  })
})
