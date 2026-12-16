import { describe, expect, it } from 'vitest'
import { OFFLINE_AFTER_MS, rootScreen, WAKING_AFTER_MS, wakeStep } from '../src/features/intro/wake.logic.ts'

const T0 = 1_000_000

describe('wakeStep', () => {
  it('plays the intro until it ends, then opens at once if the server already answered', () => {
    expect(wakeStep({ startedAt: T0, answeredAt: T0 + 400, introDoneAt: null }, T0 + 1000)).toBe('intro')
    expect(wakeStep({ startedAt: T0, answeredAt: T0 + 400, introDoneAt: T0 + 2200 }, T0 + 2200)).toBe('done')
  })

  it('floats idle after the intro, says "Waking the server" after 3 s, and opens when the answer comes', () => {
    const s = { startedAt: T0, answeredAt: null, introDoneAt: T0 + 2200 }
    expect(wakeStep(s, T0 + 2200 + WAKING_AFTER_MS - 1)).toBe('idle')
    expect(WAKING_AFTER_MS).toBe(3000)
    expect(wakeStep(s, T0 + 2200 + WAKING_AFTER_MS)).toBe('idle_waking')
    expect(wakeStep({ ...s, answeredAt: T0 + 20_000 }, T0 + 20_000)).toBe('done')
  })

  it('gives up after 60 s with no answer and opens offline', () => {
    expect(OFFLINE_AFTER_MS).toBe(60_000)
    const s = { startedAt: T0, answeredAt: null, introDoneAt: T0 + 2200 }
    expect(wakeStep(s, T0 + OFFLINE_AFTER_MS - 1)).toBe('idle_waking')
    expect(wakeStep(s, T0 + OFFLINE_AFTER_MS)).toBe('offline')
  })
})

describe('rootScreen', () => {
  const noTown = { hasTown: false }
  const town = { hasTown: true }
  it('asks for the download as soon as the intro has played, without waiting for the server', () => {
    expect(rootScreen({ demo: false, boot: noTown, step: 'idle_waking', introDone: true })).toBe('download')
    expect(rootScreen({ demo: false, boot: noTown, step: 'offline', introDone: true })).toBe('download')
    expect(rootScreen({ demo: false, boot: noTown, step: 'done', introDone: true })).toBe('download')
  })
  it('keeps the intro while it plays or while booting', () => {
    expect(rootScreen({ demo: false, boot: noTown, step: 'intro', introDone: false })).toBe('intro')
    expect(rootScreen({ demo: false, boot: null, step: 'done', introDone: true })).toBe('intro')
  })
  it('with a town, waits for the server as before', () => {
    expect(rootScreen({ demo: false, boot: town, step: 'idle_waking', introDone: true })).toBe('intro')
    expect(rootScreen({ demo: false, boot: town, step: 'done', introDone: true })).toBe('app')
    expect(rootScreen({ demo: false, boot: town, step: 'offline', introDone: true })).toBe('app')
  })
  it('the demo is always the app', () => {
    expect(rootScreen({ demo: true, boot: town, step: 'idle', introDone: true })).toBe('app')
  })
})
