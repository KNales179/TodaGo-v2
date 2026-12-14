import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { distM, loadPack, quoteFare, quoteTrip, type LngLat } from '../../src/index.ts'

const DIR = join('..', '..', 'packs', 'lucena')
const buf = readFileSync(join(DIR, 'roads.bin'))
const pack = loadPack(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
const places: { name: string; lon: number; lat: number }[] = JSON.parse(readFileSync(join(DIR, 'places.json'), 'utf8'))
const at = (name: string): LngLat => {
  const p = places.find((x) => x.name === name)
  if (!p) throw new Error(`no place ${name}`)
  return [p.lon, p.lat]
}

const CENTRE: LngLat = [121.6172, 13.9318]
const now = new Date('2026-12-14T08:00:00Z')

test('centre to SM City Lucena routes on roads and prices the road distance', () => {
  const to = at('SM City Lucena')
  const r = quoteTrip(pack, CENTRE, to, { bookingType: 'CLASSIC', now })
  if (!r.ok) throw new Error(r.error)
  const straight = distM(CENTRE, to)
  expect(r.route.distanceM).toBeGreaterThan(straight)
  expect(r.route.distanceM).toBeLessThan(straight * 3)
  expect(r.quote.distanceKm).toBeCloseTo(r.route.distanceM / 1000, 6)
  const direct = quoteFare({ bookingType: 'CLASSIC', distanceKm: r.route.distanceM / 1000, now })
  expect(direct.ok && direct.quote.total).toBe(r.quote.total)
})

test('a point at sea has no road near the destination', () =>
  expect(quoteTrip(pack, CENTRE, [121.7, 13.8], { bookingType: 'CLASSIC', now })).toEqual({ ok: false, error: 'no_road_near_dest' }))

test('a pickup at sea has no road near the pickup', () =>
  expect(quoteTrip(pack, [121.7, 13.8], CENTRE, { bookingType: 'CLASSIC', now })).toEqual({ ok: false, error: 'no_road_near_pickup' }))

test('fare errors pass through', () =>
  expect(quoteTrip(pack, CENTRE, at('SM City Lucena'), { bookingType: 'GROUP', partySize: 9, now })).toEqual({
    ok: false,
    error: 'invalid_party_size',
  }))
