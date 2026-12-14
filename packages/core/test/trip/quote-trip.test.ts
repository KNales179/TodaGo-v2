import { expect, test } from 'vitest'
import { DEFAULT_FARE_CONFIG, distM, quoteFare, quoteTrip } from '../../src/index.ts'
import { at, CENTRE, pack } from './load-lucena.ts'

const now = new Date('2026-12-14T08:00:00Z')

test('centre to SM City Lucena routes on roads and prices the road distance', () => {
  const to = at('SM City Lucena')
  const r = quoteTrip(pack, CENTRE, to, { bookingType: 'CLASSIC', now })
  if (!r.ok) throw new Error(r.error)
  const [usual] = r.options
  const straight = distM(CENTRE, to)
  expect(usual.route.distanceM).toBeGreaterThan(straight)
  expect(usual.route.distanceM).toBeLessThan(straight * 3)
  const direct = quoteFare({ bookingType: 'CLASSIC', distanceKm: usual.route.distanceM / 1000, now })
  expect(direct.ok && direct.quote.total).toBe(usual.quote.total)
})

test('prices every option', () => {
  const r = quoteTrip(pack, CENTRE, at('SM City Lucena'), { bookingType: 'CLASSIC', now })
  if (!r.ok) throw new Error(r.error)
  for (const o of r.options) expect(o.quote.distanceKm).toBeCloseTo(o.route.distanceM / 1000, 6)
})

test('a destination outside Lucena is refused', () =>
  expect(quoteTrip(pack, CENTRE, [121.0, 14.6], { bookingType: 'CLASSIC', now })).toEqual({ ok: false, error: 'outside' }))

test('fare errors pass through', () =>
  expect(quoteTrip(pack, CENTRE, at('SM City Lucena'), { bookingType: 'GROUP', partySize: 9, now })).toEqual({
    ok: false,
    error: 'invalid_party_size',
  }))

test('uses the fare config it is given', () => {
  const cfg = { ...DEFAULT_FARE_CONFIG, regular: { ...DEFAULT_FARE_CONFIG.regular, baseFare: 40 } }
  const r = quoteTrip(pack, CENTRE, at('SM City Lucena'), { bookingType: 'CLASSIC', now }, cfg)
  if (!r.ok) throw new Error(r.error)
  const direct = quoteFare({ bookingType: 'CLASSIC', distanceKm: r.options[0]!.route.distanceM / 1000, now }, cfg)
  expect(direct.ok && direct.quote.total).toBe(r.options[0]!.quote.total)
  expect(r.options[0]!.quote.total).toBeGreaterThanOrEqual(40)
})
