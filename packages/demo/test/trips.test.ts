import { quoteFare } from '@todago/core'
import { describe, expect, it } from 'vitest'
import { SAMPLE_TODAS, sampleTrips } from '../src/index.ts'
import { pack } from './pack.ts'

const now = new Date('2026-12-16T04:00:00Z')
const DAY = 86_400_000

describe('sampleTrips', () => {
  const trips = sampleTrips(pack, SAMPLE_TODAS, now, { count: 30, seed: 11 })
  it('makes the asked number of trips in the 30 days before now', () => {
    expect(trips).toHaveLength(30)
    for (const t of trips) {
      expect(t.requestedAt.getTime()).toBeLessThan(now.getTime())
      expect(t.requestedAt.getTime()).toBeGreaterThan(now.getTime() - 30 * DAY)
      expect(t.finishedAt.getTime()).toBeGreaterThan(t.requestedAt.getTime())
      expect(t.finishedAt.getTime()).toBeLessThanOrEqual(now.getTime())
    }
  })
  it('prices each trip like core', () => {
    for (const t of trips) {
      const q = quoteFare({ bookingType: t.kind, partySize: t.partySize, distanceKm: t.distanceM / 1000, now: t.requestedAt })
      expect(q.ok && q.quote.total).toBe(t.fare.total)
    }
  })
  it('mostly completes, sometimes cancels', () => {
    const done = trips.filter((t) => t.status === 'completed').length
    expect(done).toBeGreaterThan(20)
    expect(done).toBeLessThan(30)
  })
  it('is the same for the same seed', () => {
    expect(sampleTrips(pack, SAMPLE_TODAS, now, { count: 5, seed: 11 }).map((t) => t.fare.total)).toEqual(trips.slice(0, 5).map((t) => t.fare.total))
  })
  it('applies a discount it is given', () => {
    const d = sampleTrips(pack, SAMPLE_TODAS, now, { count: 30, seed: 11, discount: { kind: 'student', approved: true, validUntil: new Date(now.getTime() + 365 * DAY) } })
    expect(d.some((t) => t.fare.discountAmount > 0)).toBe(true)
  })
})
