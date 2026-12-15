import { describe, expect, it, vi } from 'vitest'
import { apiBase } from '../src/lib/env.ts'
import { errorText } from '../src/lib/errors.ts'
import { ApiFailure } from '../src/lib/api/http.ts'
import { createSession, sessionTokenStore, REFRESH_KEY } from '../src/lib/api/session.ts'
import { createApi } from '../src/lib/api/client.ts'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const BASE = 'http://api.test'

/** A fake API: access token "a2" is good; "a1" has expired; refresh token "r1" swaps to a2/r2. */
function fakeFetch(opts: { refreshOk?: boolean } = {}) {
  const calls: { url: string; init: RequestInit }[] = []
  const impl = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    const auth = (init.headers as Record<string, string>).authorization
    if (url.endsWith('/v1/auth/refresh')) {
      const body = JSON.parse(String(init.body)) as { refreshToken: string }
      return opts.refreshOk === false || body.refreshToken !== 'r1' ? json(401, { error: 'refresh_invalid' }) : json(200, { accessToken: 'a2', refreshToken: 'r2' })
    }
    if (url.endsWith('/conflict')) return json(409, { error: 'conflict', id: 'x' })
    return auth === 'Bearer a2' ? json(200, { ok: true, url }) : json(401, { error: 'unauthenticated' })
  })
  return { impl: impl as unknown as typeof fetch, calls }
}

describe('session', () => {
  it('three calls failing together share one refresh and all succeed', async () => {
    const f = fakeFetch()
    const s = createSession(sessionTokenStore(), f.impl, BASE)
    await s.signIn({ accessToken: 'a1', refreshToken: 'r1' } as never)
    const out = await Promise.all([s.request('GET', '/x'), s.request('GET', '/y'), s.request('GET', '/z')])
    expect(out).toHaveLength(3)
    expect(f.calls.filter((c) => c.url.endsWith('/v1/auth/refresh'))).toHaveLength(1)
    expect(sessionStorage.getItem(REFRESH_KEY)).toBe('r2')
  })

  it('a refused refresh signs out, drops the stored refresh token and throws signed_out', async () => {
    const f = fakeFetch({ refreshOk: false })
    const s = createSession(sessionTokenStore(), f.impl, BASE)
    await s.signIn({ accessToken: 'a1', refreshToken: 'r1' } as never)
    const results = await Promise.allSettled([s.request('GET', '/x'), s.request('GET', '/y')])
    for (const r of results) expect((r as PromiseRejectedResult).reason).toMatchObject({ status: 401, code: 'signed_out' })
    expect(f.calls.filter((c) => c.url.endsWith('/v1/auth/refresh'))).toHaveLength(1)
    expect(s.current()).toBeNull()
    expect(sessionStorage.getItem(REFRESH_KEY)).toBeNull()
  })

  it('turns an error body into ApiFailure with its extra fields', async () => {
    const s = createSession(sessionTokenStore(), fakeFetch().impl, BASE)
    await expect(s.request('POST', '/conflict', {}, { auth: false })).rejects.toMatchObject({ status: 409, code: 'conflict', extra: { id: 'x' } })
  })

  it('a dropped connection is network', async () => {
    const s = createSession(sessionTokenStore(), (async () => { throw new TypeError('Failed to fetch') }) as unknown as typeof fetch, BASE)
    const err = await s.request('GET', '/x').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiFailure)
    expect((err as ApiFailure).code).toBe('network')
  })

  it('keeps only the refresh token, in sessionStorage, and restores by refreshing once', async () => {
    sessionStorage.setItem(REFRESH_KEY, 'r1')
    const f = fakeFetch()
    const s = createSession(sessionTokenStore(), f.impl, BASE)
    expect(await s.restore()).toEqual({ accessToken: 'a2', refreshToken: 'r2' })
    expect(f.calls).toHaveLength(1)
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('a2')
    await s.request('GET', '/x')
    expect(f.calls).toHaveLength(2)
  })

  it('restore with nothing stored stays signed out without calling the API', async () => {
    const f = fakeFetch()
    const s = createSession(sessionTokenStore(), f.impl, BASE)
    expect(await s.restore()).toBeNull()
    expect(f.calls).toHaveLength(0)
  })

  it('the client sends query strings and bodies to the right routes', async () => {
    const f = fakeFetch()
    const s = createSession(sessionTokenStore(), f.impl, BASE)
    await s.signIn({ accessToken: 'a2', refreshToken: 'r2' } as never)
    const api = createApi(s)
    await api.accounts({ q: 'ana b', role: 'driver' })
    await api.audit({ before: 'abc', action: 'driver.' })
    await api.setStatus('id1', { status: 'banned', reason: 'x' })
    expect(f.calls.map((c) => `${c.init.method} ${c.url.slice(BASE.length)}`)).toEqual([
      'GET /v1/admin/accounts?q=ana+b&role=driver',
      'GET /v1/admin/audit?before=abc&action=driver.',
      'POST /v1/admin/accounts/id1/status',
    ])
    expect(JSON.parse(String(f.calls[2]!.init.body))).toEqual({ status: 'banned', reason: 'x' })
  })
})

describe('env and errors', () => {
  it('uses VITE_API_URL, else localhost:4000, without a trailing slash', () => {
    expect(apiBase('https://api.example.ph/')).toBe('https://api.example.ph')
    expect(apiBase(undefined)).toBe('http://localhost:4000')
    expect(apiBase('')).toBe('http://localhost:4000')
  })

  it('gives specific text for known codes and a generic line otherwise', () => {
    expect(errorText('last_super_admin')).toMatch(/super admin/i)
    expect(errorText('cannot_remove_self')).toMatch(/yourself/i)
    expect(errorText('mfa_invalid')).toMatch(/code/i)
    expect(errorText('what_is_this')).toBe('Something went wrong. Please try again.')
  })
})
