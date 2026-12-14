import { buildSearch, type FareQuote, type Place } from '@todago/core'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { bookErrorAction, discountLine, searchPlaces } from '../src/features/booking/booking.logic.ts'
import { peso } from '../src/lib/format.ts'
import { savePlace, type SavedPlace } from '../src/lib/saved-places.ts'

const places = JSON.parse(readFileSync(join(__dirname, '../../../packs/lucena/places.json'), 'utf8')) as Place[]
const search = buildSearch(places)
const saved: SavedPlace[] = [
  { kind: 'home', label: 'Home · Purok 3, Ibabang Dupay', point: [121.62, 13.94] },
  { kind: 'school', label: 'Manuel S. Enverga University', point: [121.61, 13.95] },
]

describe('searchPlaces', () => {
  it('puts matching saved places first, then the town, at most 20', () => {
    const out = searchPlaces(search, saved, 'enverga', [121.6172, 13.9318])
    expect(out[0]).toMatchObject({ source: 'saved', label: 'Manuel S. Enverga University' })
    expect(out.slice(1).every((r) => r.source === 'place')).toBe(true)
    expect(out.length).toBeLessThanOrEqual(20)
  })

  it('matches saved places by their kind name too, and an empty query lists the saved ones', () => {
    expect(searchPlaces(search, saved, 'home', null)[0]).toMatchObject({ source: 'saved', kind: 'home' })
    expect(searchPlaces(search, saved, '  ', null).map((r) => r.source)).toEqual(['saved', 'saved'])
  })

  it('saving a kind again replaces it', () => {
    const next = savePlace(saved, { kind: 'home', label: 'New home', point: [1, 2] })
    expect(next.filter((p) => p.kind === 'home')).toEqual([{ kind: 'home', label: 'New home', point: [1, 2] }])
  })
})

describe('discountLine', () => {
  const q = (discountPct: number, subtotal: number, total: number) => ({ discountPct, discountAmount: subtotal - total, subtotal, total }) as FareQuote
  it('shows the discount and the price before it, or nothing without one', () => {
    expect(discountLine(q(20, 25, 20), 'Student')).toBe('Student −20% (was ₱25)')
    expect(discountLine(q(0, 25, 25), 'Student')).toBeNull()
    expect(discountLine(q(20, 25, 20), null)).toBeNull()
  })
})

describe('peso', () => {
  it('drops .00 and keeps centavos', () => {
    expect(peso(25)).toBe('₱25')
    expect(peso(25.5)).toBe('₱25.50')
    expect(peso(1250)).toBe('₱1,250')
  })
})

describe('bookErrorAction', () => {
  it('re-quotes a stale price, opens the ride already going, and shows anything else', () => {
    expect(bookErrorAction('quote_expired')).toBe('requote')
    expect(bookErrorAction('quote_used')).toBe('requote')
    expect(bookErrorAction('fare_changed')).toBe('requote')
    expect(bookErrorAction('active_ride_exists')).toBe('open_active')
    expect(bookErrorAction('network')).toBe('show')
  })
})
