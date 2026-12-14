// Plan a trip on the offline Lucena road graph, then price every way to go. The phone and the server run this same code.
import { quoteFare } from '../fare/quote.ts'
import type { FareConfig, FareInput, FareQuote } from '../fare/types.ts'
import { DEFAULT_FARE_CONFIG } from '../fare/defaults.ts'
import type { LngLat } from '../geo/types.ts'
import { planTrip, type LoadedPack, type WayToGo } from './plan-trip.ts'

export type TripQuoteResult =
  | { ok: true; options: { route: WayToGo; quote: FareQuote }[] }
  | { ok: false; error: 'outside' | 'no_road' | 'no_route' | 'invalid_distance' | 'invalid_party_size' }

const PLAN_ERRORS = { outside: 'outside', 'no-road': 'no_road', 'no-route': 'no_route' } as const

/** The usual route first, each option priced with quoteFare on its own road distance, under `cfg` (the server passes the current version). */
export function quoteTrip(pack: LoadedPack, from: LngLat, to: LngLat, fare: Omit<FareInput, 'distanceKm'>, cfg: FareConfig = DEFAULT_FARE_CONFIG): TripQuoteResult {
  const plan = planTrip(pack, from, to)
  if (plan.kind !== 'route') return { ok: false, error: PLAN_ERRORS[plan.kind] }
  const options: { route: WayToGo; quote: FareQuote }[] = []
  for (const route of plan.options) {
    const priced = quoteFare({ ...fare, distanceKm: route.distanceM / 1000 }, cfg)
    if (!priced.ok) return priced
    options.push({ route, quote: priced.quote })
  }
  return { ok: true, options }
}
