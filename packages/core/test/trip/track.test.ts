import { describe, expect, it } from 'vitest'
import { acceptFix, TripTracker, type Fix } from '../../src/trip/track.ts'

const M_LAT = 1 / 111_320
const M_LON = 1 / (111_320 * Math.cos((13.93 * Math.PI) / 180))
const fix = (eastM: number, northM: number, t: number, accuracy = 10): Fix => ({ lon: 121.61 + eastM * M_LON, lat: 13.93 + northM * M_LAT, t, accuracy })

describe('acceptFix', () => {
  it('drops poor fixes', () => expect(acceptFix(null, fix(0, 0, 0, 60))).toBe(false))
  it('keeps the first good fix', () => expect(acceptFix(null, fix(0, 0, 0))).toBe(true))
  it('drops jitter while standing still', () => expect(acceptFix(fix(0, 0, 0), fix(5, -4, 1000))).toBe(false))
  it('drops a jump no tricycle can make', () => expect(acceptFix(fix(0, 0, 0), fix(500, 0, 2000))).toBe(false))
  it('keeps real movement', () => expect(acceptFix(fix(0, 0, 0), fix(40, 0, 5000))).toBe(true))
  it('keeps a long move after a long pause (the app was asleep)', () => expect(acceptFix(fix(0, 0, 0), fix(900, 0, 120_000))).toBe(true))
})

describe('TripTracker', () => {
  const straight = async (a: [number, number], b: [number, number]) => ({
    distanceM: Math.hypot((b[0] - a[0]) / M_LON, (b[1] - a[1]) / M_LAT),
    coords: [a, b],
  })
  it('adds nothing for 60 jittery fixes in one place', async () => {
    const tr = new TripTracker(straight)
    for (let i = 0; i < 60; i++) await tr.add(fix(Math.sin(i) * 5, Math.cos(i * 1.7) * 5, i * 1000))
    expect(tr.distanceM).toBe(0)
  })
  it('sums legs in order, even when fixes arrive faster than legs resolve', async () => {
    const slow = async (a: [number, number], b: [number, number]) => {
      await new Promise((r) => setTimeout(r, Math.random() * 10))
      return straight(a, b)
    }
    const tr = new TripTracker(slow)
    const adds = [0, 50, 100, 150, 200].map((e, i) => tr.add(fix(e, 0, i * 6000)))
    await Promise.all(adds)
    expect(tr.distanceM).toBeCloseTo(200, 0)
    expect(tr.path[0][0]).toBeLessThan(tr.path.at(-1)![0])
  })
  it('falls back to a straight line when a leg cannot be routed', async () => {
    const tr = new TripTracker(async () => null)
    await tr.add(fix(0, 0, 0))
    await tr.add(fix(100, 0, 10_000))
    expect(tr.distanceM).toBeCloseTo(100, 0)
  })
})

describe('TripTracker recovers from a wild fix', () => {
  const straight = async (a: [number, number], b: [number, number]) => ({ distanceM: Math.hypot((b[0] - a[0]) / M_LON, (b[1] - a[1]) / M_LAT), coords: [a, b] })
  it('a bad first fix is replaced once three agreeing fixes arrive, and only real movement counts', async () => {
    const tr = new TripTracker(straight)
    await tr.add(fix(2000, 0, 0)) // wild: 2 km off
    for (let i = 1; i <= 8; i++) await tr.add(fix(i * 30, 0, i * 5000)) // driving east, 30 m every 5 s
    expect(tr.distanceM).toBeGreaterThan(150)
    expect(tr.distanceM).toBeLessThan(260)
  })
  it('a single wild fix mid-trip is ignored', async () => {
    const tr = new TripTracker(straight)
    for (let i = 0; i <= 4; i++) await tr.add(fix(i * 30, 0, i * 5000))
    await tr.add(fix(3000, 0, 26_000))
    for (let i = 5; i <= 8; i++) await tr.add(fix(i * 30, 0, i * 5000 + 2000))
    expect(tr.distanceM).toBeCloseTo(240, -1)
  })
})
