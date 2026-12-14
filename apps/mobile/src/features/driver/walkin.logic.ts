// The walk-in fare while the meter runs (spec §14): the server's meterM priced with the same core rule it uses.
import { quoteFare, type FareConfig } from '@todago/core'

/** Shown before the trike moves: the first-km fare. */
const MIN_M = 1

export function liveFare(meterM: number | null, cfg: FareConfig, now: Date): number {
  const r = quoteFare({ bookingType: 'WALK_IN', distanceKm: Math.max(meterM ?? 0, MIN_M) / 1000, now }, cfg)
  return r.ok ? r.quote.total : 0
}
