// Booking choices (spec §14): what the search shows, how a discount reads, and what a refused booking leads to.
import type { FareQuote, LngLat, PlaceSearch } from '@todago/core'
import { t } from '../../lib/i18n/index.ts'
import { peso } from '../../lib/format.ts'
import type { SavedKind, SavedPlace } from '../../lib/saved-places.ts'

export interface PlaceResult {
  source: 'saved' | 'place'
  label: string
  sub?: string
  point: LngLat
  kind: SavedKind | string
}

const MAX_RESULTS = 20
const KIND_KEY = { home: 'book.home', school: 'book.school', work: 'book.work' } as const

/** Saved places that match come first (by label or by their kind's name in either language), then the town's. */
export function searchPlaces(search: PlaceSearch | null, saved: SavedPlace[], query: string, near: LngLat | null): PlaceResult[] {
  const q = query.trim().toLowerCase()
  const mine = saved
    .filter((s) => !q || s.label.toLowerCase().includes(q) || s.kind.includes(q) || t(KIND_KEY[s.kind]).toLowerCase().includes(q))
    .map((s): PlaceResult => ({ source: 'saved', label: s.label, sub: t(KIND_KEY[s.kind]), point: s.point, kind: s.kind }))
  if (!q || !search) return mine.slice(0, MAX_RESULTS)
  const town = search
    .search(q, MAX_RESULTS - mine.length, near ?? undefined)
    .map((p): PlaceResult => ({ source: 'place', label: p.name, sub: p.near, point: [p.lon, p.lat], kind: p.kind }))
  return [...mine, ...town].slice(0, MAX_RESULTS)
}

/** "Student −20% (was ₱25)", or null when there is no discount on this fare. */
export function discountLine(q: FareQuote, kindLabel: string | null): string | null {
  if (!kindLabel || q.discountAmount <= 0) return null
  return t('book.discount', { kind: kindLabel, pct: q.discountPct, was: peso(q.subtotal) })
}

export type BookErrorAction = 'requote' | 'open_active' | 'show'

export function bookErrorAction(code: string): BookErrorAction {
  if (code === 'quote_expired' || code === 'quote_used' || code === 'fare_changed') return 'requote'
  if (code === 'active_ride_exists') return 'open_active'
  return 'show'
}
