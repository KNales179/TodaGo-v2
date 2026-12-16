// The root layout sends people to the welcome screen when they sign out. Opening the app with no saved session is
// not a sign-out: reacting to it re-navigated while the intro showed and remounted the app in a loop.
import { describe, expect, it } from 'vitest'
import { createSession, memoryTokenStore, watchSignOut } from '../src/lib/api/session.ts'

const noFetch = (() => Promise.reject(new Error('no network in this test'))) as unknown as typeof fetch
const tokens = { accessToken: 'a', refreshToken: 'r' }

describe('watchSignOut', () => {
  it('stays quiet when the app opens with no saved session', async () => {
    const s = createSession(memoryTokenStore(null), noFetch, 'http://api')
    let calls = 0
    watchSignOut(s, () => calls++)
    await s.restore()
    expect(calls).toBe(0)
  })

  it('fires once when a signed-in person signs out', async () => {
    const s = createSession(memoryTokenStore(null), noFetch, 'http://api')
    let calls = 0
    watchSignOut(s, () => calls++)
    await s.signIn({ ...tokens, account: {} } as unknown as Parameters<typeof s.signIn>[0])
    await s.signOut()
    await s.signOut()
    expect(calls).toBe(1)
  })

  it('fires when a restored session is signed out', async () => {
    const s = createSession(memoryTokenStore(tokens), noFetch, 'http://api')
    let calls = 0
    watchSignOut(s, () => calls++)
    await s.restore()
    expect(calls).toBe(0)
    await s.signOut()
    expect(calls).toBe(1)
  })

  it('stops after unsubscribing', async () => {
    const s = createSession(memoryTokenStore(tokens), noFetch, 'http://api')
    let calls = 0
    const stop = watchSignOut(s, () => calls++)
    await s.restore()
    stop()
    await s.signOut()
    expect(calls).toBe(0)
  })
})
