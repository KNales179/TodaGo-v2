import { DEFAULT_FARE_CONFIG, quoteFare, type LngLat } from '@todago/core'
import { describe, expect, it } from 'vitest'
import { FixGate, MAX_FIX_ACCURACY_M } from '../src/features/driver/fix-sender.logic.ts'
import { moveStop, offerExpired, secondsLeft } from '../src/features/driver/offers.logic.ts'
import { liveFare } from '../src/features/driver/walkin.logic.ts'

const T0 = Date.parse('2026-12-14T08:00:00Z')
const P: LngLat = [121.6172, 13.9318]
const east = (p: LngLat, m: number): LngLat => [p[0] + m / (111_320 * Math.cos((p[1] * Math.PI) / 180)), p[1]]

describe('offer countdown', () => {
  it('counts whole seconds down to 0 and never below', () => {
    const exp = new Date(T0 + 30_000).toISOString()
    expect(secondsLeft(exp, T0)).toBe(30)
    expect(secondsLeft(exp, T0 + 29_100)).toBe(1)
    expect(secondsLeft(exp, T0 + 30_000)).toBe(0)
    expect(secondsLeft(exp, T0 + 90_000)).toBe(0)
  })

  it('an offer at 0 s is expired, so Accept shows "expired" instead of firing', () => {
    const exp = new Date(T0 + 30_000).toISOString()
    expect(offerExpired(exp, T0 + 29_999)).toBe(false)
    expect(offerExpired(exp, T0 + 30_000)).toBe(true)
  })
})

describe('FixGate', () => {
  it('sends the first good fix, then one every 5 s or every 20 m moved', () => {
    const g = new FixGate()
    expect(g.accept({ point: P, accuracyM: 8, at: T0 })).toBe(true)
    expect(g.accept({ point: east(P, 5), accuracyM: 8, at: T0 + 1000 })).toBe(false)
    expect(g.accept({ point: east(P, 25), accuracyM: 8, at: T0 + 2000 })).toBe(true)
    expect(g.accept({ point: east(P, 26), accuracyM: 8, at: T0 + 6999 })).toBe(false)
    expect(g.accept({ point: east(P, 26), accuracyM: 8, at: T0 + 7000 })).toBe(true)
  })

  it('a burst of poor or repeated fixes sends nothing extra', () => {
    const g = new FixGate()
    expect(g.accept({ point: P, accuracyM: 8, at: T0 })).toBe(true)
    let sent = 0
    for (let i = 1; i <= 20; i++) if (g.accept({ point: east(P, i % 2 ? 300 : 0), accuracyM: MAX_FIX_ACCURACY_M + 50, at: T0 + i * 200 })) sent++
    for (let i = 1; i <= 20; i++) if (g.accept({ point: P, accuracyM: 8, at: T0 + i * 200 })) sent++
    expect(sent).toBe(0)
    expect(MAX_FIX_ACCURACY_M).toBe(100)
    expect(g.accept({ point: P, accuracyM: 101, at: T0 + 60_000 })).toBe(false)
  })
})

describe('liveFare', () => {
  it('prices the walk-in meter like the server, and the first-km fare before it moves', () => {
    const now = new Date(T0)
    const at = (km: number) => (quoteFare({ bookingType: 'WALK_IN', distanceKm: km, now }, DEFAULT_FARE_CONFIG) as { ok: true; quote: { total: number } }).quote.total
    expect(liveFare(2800, DEFAULT_FARE_CONFIG, now)).toBe(at(2.8))
    expect(liveFare(null, DEFAULT_FARE_CONFIG, now)).toBe(at(0.001))
    expect(liveFare(0, DEFAULT_FARE_CONFIG, now)).toBe(at(0.001))
  })
})

describe('moveStop', () => {
  it('swaps a stop with its neighbour and leaves the ends alone', () => {
    expect(moveStop(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c'])
    expect(moveStop(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b'])
    expect(moveStop(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c'])
    expect(moveStop(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c'])
    expect(moveStop(['a', 'b'], 'zz', 1)).toEqual(['a', 'b'])
  })
})
