import { distM } from '../geo/bearing.ts'
import type { LngLat } from '../geo/types.ts'
import { MATCH } from './constants.ts'
import type { TodaLine } from './types.ts'

/** The TODA whose terminal zone the driver is in (nearest terminal wins), worked out on the server from the driver's position. */
export function driverZone(pos: LngLat, todas: TodaLine[]): string | null {
  let best: string | null = null
  let bestD = Infinity
  for (const t of todas) {
    if (!t.active) continue
    const d = distM(pos, t.terminal)
    const radius = t.radiusMeters > 0 ? t.radiusMeters : MATCH.DRIVER_ZONE_DEFAULT_M
    if (d <= radius && d < bestD) {
      bestD = d
      best = t.id
    }
  }
  return best
}
