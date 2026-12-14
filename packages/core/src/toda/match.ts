import { angleDiffDeg, bearingDeg, distM } from '../geo/bearing.ts'
import { distanceToLineM } from '../geo/distance.ts'
import type { LngLat } from '../geo/types.ts'
import { MATCH } from './constants.ts'
import type { TodaLine, TodaMatch, Zone } from './types.ts'

const nearestLineM = (p: LngLat, lines: LngLat[][]) => Math.min(...lines.map((l) => distanceToLineM(p, l)))

/** Direction of the main line where it passes closest to the stop. */
function lineHeadingAt(stop: LngLat, main: LngLat[]): number {
  let best = 0
  let bestD = Infinity
  main.forEach((p, i) => {
    const d = distM(stop, p)
    if (d < bestD) {
      bestD = d
      best = i
    }
  })
  const prev = main[Math.max(best - 1, 0)]!
  const next = main[Math.min(best + 1, main.length - 1)]!
  return bearingDeg(prev, next)
}

/** True when the destination is near a stop, and (unless very close) ahead of it along the main line. */
function servedByStop(dest: LngLat, toda: TodaLine): boolean {
  let stop: LngLat | null = null
  let stopD = Infinity
  for (const s of toda.stops) {
    const d = distM(dest, s)
    if (d < stopD) {
      stopD = d
      stop = s
    }
  }
  if (!stop || stopD > MATCH.DEST_STOP_M) return false
  const main = toda.lines[0] ?? []
  if (main.length < 2 || stopD <= MATCH.STOP_ANY_DIRECTION_M) return true
  return angleDiffDeg(lineHeadingAt(stop, main), bearingDeg(stop, dest)) <= MATCH.FORWARD_MAX_DEG
}

/** Which TODA serves a trip, and how close the pickup is to its terminal (docs/spec/rules.md §3). */
export function matchToda(pickup: LngLat, dest: LngLat, todas: TodaLine[]): TodaMatch {
  if (![...pickup, ...dest].every(Number.isFinite)) return { todaId: null, candidateIds: [], zone: 'FAR' }
  const candidates: { id: string; terminalM: number; destLineM: number; pickupLineM: number }[] = []

  for (const t of todas) {
    if (!t.active) continue
    const lines = t.lines.filter((l) => l.length >= 2)
    if (!lines.length) continue

    const pickupLineM = nearestLineM(pickup, lines)
    if (!(pickupLineM <= MATCH.PICKUP_ROUTE_M)) continue

    const destLineM = nearestLineM(dest, lines)
    if (!(destLineM <= MATCH.DEST_ROUTE_M) && !servedByStop(dest, t)) continue

    candidates.push({ id: t.id, terminalM: distM(pickup, t.terminal), destLineM, pickupLineM })
  }

  if (!candidates.length) return { todaId: null, candidateIds: [], zone: 'FAR' }

  candidates.sort((a, b) => a.terminalM - b.terminalM || a.destLineM - b.destLineM || a.pickupLineM - b.pickupLineM)
  const best = candidates[0]!
  const zone: Zone = best.terminalM <= MATCH.INTODA_M ? 'INTODA' : best.terminalM <= MATCH.NEARTODA_M ? 'NEARTODA' : 'FAR'
  return { todaId: best.id, candidateIds: candidates.map((c) => c.id), zone }
}
