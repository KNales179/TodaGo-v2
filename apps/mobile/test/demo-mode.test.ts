// Demo mode on the phone (spec §16): the app's fetch and token store switch to the demo while it is on.
import { afterEach, describe, expect, it } from 'vitest'
import type { Tokens, TokenStore } from '../src/lib/api/session.ts'
import { currentDemoFetch, demoAwareStore, demoServer, enterDemo, isDemo, leaveDemo, switchFetch } from '../src/lib/demo/mode.ts'
import { newClock, town } from './demo-town.ts'

afterEach(() => leaveDemo())

const res = (tag: string) => ({ ok: true, status: 200, json: async () => tag }) as unknown as Response
const real = (async () => res('real')) as unknown as typeof fetch
const fake = (async () => res('demo')) as unknown as typeof fetch

describe('demo mode', () => {
  it('switchFetch uses the demo fetch only while there is one', async () => {
    let demo: typeof fetch | null = null
    const f = switchFetch(real, () => demo)
    expect(await (await f('http://x/health')).json()).toBe('real')
    demo = fake
    expect(await (await f('http://x/health')).json()).toBe('demo')
    demo = null
    expect(await (await f('http://x/health')).json()).toBe('real')
  })

  it('demoAwareStore never saves in the demo and passes through otherwise', async () => {
    const saved: (Tokens | null)[] = []
    const store: TokenStore = { load: async () => ({ accessToken: 'a', refreshToken: 'r' }), save: async (t) => void saved.push(t) }
    let on = true
    const s = demoAwareStore(store, () => on)
    await s.save({ accessToken: 'demo', refreshToken: 'demo' })
    await s.save(null)
    expect(saved).toEqual([])
    on = false
    await s.save(null)
    expect(saved).toEqual([null])
    expect(await s.load()).toEqual({ accessToken: 'a', refreshToken: 'r' })
  })

  it('enterDemo starts a demo server the app fetch answers from', async () => {
    expect(isDemo()).toBe(false)
    const server = enterDemo('passenger', town, newClock())
    expect(isDemo()).toBe(true)
    expect(demoServer()).toBe(server)
    const f = switchFetch(real, currentDemoFetch)
    const me = (await (await f('http://api.example/v1/me')).json()) as { account: { demo?: boolean } }
    expect(me.account.demo).toBe(true)
  })

  it('leaveDemo stops the server: no timer fires afterwards', async () => {
    const sched = newClock()
    const server = enterDemo('driver', town, sched)
    await server.handle('POST', '/v1/driver/online', { online: true })
    const seen: string[] = []
    server.on((e) => seen.push(e))
    leaveDemo()
    expect(isDemo()).toBe(false)
    expect(demoServer()).toBeNull()
    sched.advance(120_000)
    expect(seen).toEqual([])
  })

  it('entering again replaces and stops the old server', () => {
    const sched = newClock()
    const first = enterDemo('driver', town, sched)
    const seen: string[] = []
    first.on((e) => seen.push(e))
    enterDemo('passenger', town, newClock())
    sched.advance(120_000)
    expect(seen).toEqual([])
    expect(demoServer()?.role).toBe('passenger')
  })
})
