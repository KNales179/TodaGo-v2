import { describe, expect, test } from 'vitest'
import { DEFAULT_FARE_CONFIG, quoteFare, type FareInput } from '../../src/index.ts'

const now = new Date('2026-12-14T08:00:00Z')
const tomorrow = new Date('2026-12-15T08:00:00Z')
const yesterday = new Date('2026-12-13T08:00:00Z')
const student = { kind: 'student' as const, approved: true, validUntil: tomorrow }
const senior = { kind: 'senior' as const, approved: true, validUntil: tomorrow }

const total = (input: Omit<FareInput, 'now'>) => {
  const r = quoteFare({ ...input, now })
  if (!r.ok) throw new Error(r.error)
  return r.quote
}

describe('worked examples (spec §2)', () => {
  test('CLASSIC 1.5 km → 20', () => expect(total({ bookingType: 'CLASSIC', distanceKm: 1.5 }).total).toBe(20))
  test('CLASSIC 2.01 km → 25', () => expect(total({ bookingType: 'CLASSIC', distanceKm: 2.01 }).total).toBe(25))
  test('CLASSIC 4.0 km → 30', () => expect(total({ bookingType: 'CLASSIC', distanceKm: 4 }).total).toBe(30))
  test('GROUP of 3, 2.5 km → 75', () =>
    expect(total({ bookingType: 'GROUP', distanceKm: 2.5, partySize: 3 })).toMatchObject({ perPassenger: 25, subtotal: 75, total: 75 }))
  test('GROUP of 3, 2.5 km, student holder → 70', () =>
    expect(total({ bookingType: 'GROUP', distanceKm: 2.5, partySize: 3, discount: student })).toMatchObject({ discountAmount: 5, total: 70 }))
  test('SOLO 0.8 km → 30', () => expect(total({ bookingType: 'SOLO', distanceKm: 0.8 }).total).toBe(30))
  test('SOLO 1.2 km → 60', () => expect(total({ bookingType: 'SOLO', distanceKm: 1.2 }).total).toBe(60))
  test('SOLO 3.5 km → 80', () => expect(total({ bookingType: 'SOLO', distanceKm: 3.5 }).total).toBe(80))
  test('SOLO 3.5 km, senior → 64', () =>
    expect(total({ bookingType: 'SOLO', distanceKm: 3.5, discount: senior })).toMatchObject({ discountPct: 20, discountAmount: 16, total: 64 }))
  test('CLASSIC 3 km, student expired yesterday → 25', () =>
    expect(total({ bookingType: 'CLASSIC', distanceKm: 3, discount: { ...student, validUntil: yesterday } })).toMatchObject({ discountAmount: 0, total: 25 }))
})

test('group discount applies to one share', () => {
  const r = quoteFare({ bookingType: 'GROUP', distanceKm: 2.5, partySize: 3, discount: student, now })
  expect(r).toMatchObject({ ok: true, quote: { perPassenger: 25, subtotal: 75, discountAmount: 5, total: 70 } })
})

test('rejects non-finite distance', () => {
  for (const d of [NaN, Infinity, -1, 0])
    expect(quoteFare({ bookingType: 'CLASSIC', distanceKm: d, now })).toEqual({ ok: false, error: 'invalid_distance' })
})

test('rejects group of 1 and of 6', () => {
  for (const partySize of [1, 6])
    expect(quoteFare({ bookingType: 'GROUP', distanceKm: 3, partySize, now })).toEqual({ ok: false, error: 'invalid_party_size' })
})

test('rejects a non-integer group size', () =>
  expect(quoteFare({ bookingType: 'GROUP', distanceKm: 3, partySize: 2.5, now })).toEqual({ ok: false, error: 'invalid_party_size' }))

test('unapproved discount is ignored', () =>
  expect(total({ bookingType: 'CLASSIC', distanceKm: 3, discount: { ...student, approved: false } }).total).toBe(25))

test('discounts disabled in config are ignored', () => {
  const cfg = { ...DEFAULT_FARE_CONFIG, discounts: { ...DEFAULT_FARE_CONFIG.discounts, enabled: false } }
  const r = quoteFare({ bookingType: 'CLASSIC', distanceKm: 3, discount: student, now }, cfg)
  expect(r).toMatchObject({ ok: true, quote: { total: 25, discountAmount: 0 } })
})

test('walk-in uses regular rule', () =>
  expect(total({ bookingType: 'WALK_IN', distanceKm: 3 })).toMatchObject({ rule: 'regular', total: 25 }))

test('classic ignores a party size it was given', () =>
  expect(total({ bookingType: 'CLASSIC', distanceKm: 3, partySize: 4 })).toMatchObject({ partySize: 1, total: 25 }))

test('quote shows billable extra km', () =>
  expect(total({ bookingType: 'CLASSIC', distanceKm: 4.2 })).toMatchObject({ billableExtraKm: 3, distanceKm: 4.2 }))
