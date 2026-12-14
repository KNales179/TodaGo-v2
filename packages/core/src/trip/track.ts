// Trip mode's measuring: keep good GPS fixes, join them with the road route actually driven, and add it up.
// A leg is a road route, so a gap (the app was paused) is filled with the road between the two fixes.
import { haversineM } from '../geo/distance.ts'

import type { LngLat as LonLat } from '../geo/types.ts'
export interface Fix {
  lon: number
  lat: number
  accuracy: number // metres
  t: number // ms
}
export interface Leg {
  distanceM: number
  coords: LonLat[]
}

export const MAX_ACCURACY_M = 35
export const MAX_SPEED_MS = 22 // ~80 km/h: faster than any tricycle

export type FixKind = 'ok' | 'poor' | 'jitter' | 'jump'

export function classifyFix(prev: Fix | null, fix: Fix): FixKind {
  if (!(fix.accuracy <= MAX_ACCURACY_M)) return 'poor'
  if (!prev) return 'ok'
  const dt = (fix.t - prev.t) / 1000
  if (dt <= 0) return 'poor'
  const d = haversineM(prev.lon, prev.lat, fix.lon, fix.lat)
  if (d / dt > MAX_SPEED_MS) return 'jump'
  // Two fixes can each be off by their accuracy, so anything smaller than both together is wobble, not movement.
  return d >= Math.max(8, prev.accuracy + fix.accuracy) ? 'ok' : 'jitter'
}

export const acceptFix = (prev: Fix | null, fix: Fix) => classifyFix(prev, fix) === 'ok'

export class TripTracker {
  distanceM = 0
  path: LonLat[] = []
  last: Fix | null = null
  private queue: Promise<void> = Promise.resolve()

  private leg: (from: LonLat, to: LonLat) => Promise<Leg | null>

  constructor(leg: (from: LonLat, to: LonLat) => Promise<Leg | null>) {
    this.leg = leg
  }

  // Fixes that look like impossible jumps from the last good one. If three in a row agree with each other,
  // the last good fix was the bad one (or GPS caught up after a gap), so they are taken.
  private suspects: Fix[] = []

  /** Accepts or drops a fix; legs are measured strictly in order. Resolves when this fix is accounted for. */
  add(fix: Fix): Promise<boolean> {
    const kind = classifyFix(this.last, fix)
    if (kind === 'ok') {
      this.suspects = []
      return this.take(fix)
    }
    if (kind === 'jitter') this.suspects = []
    if (kind !== 'jump') return this.queue.then(() => false)

    const prevSuspect = this.suspects.at(-1)
    this.suspects = prevSuspect && classifyFix(prevSuspect, fix) !== 'jump' ? [...this.suspects, fix] : [fix]
    if (this.suspects.length < 3) return this.queue.then(() => false)

    const agreed = this.suspects
    this.suspects = []
    if (this.path.length <= 1 && this.distanceM === 0) {
      // Only the starting fix so far, and it was the wild one: start again from the agreeing fixes.
      this.last = null
      this.queue = this.queue.then(() => void (this.path = []))
    }
    let last: Promise<boolean> = Promise.resolve(true)
    for (const f of agreed) last = this.take(f)
    return last
  }

  private take(fix: Fix): Promise<boolean> {
    const prev = this.last
    this.last = fix
    const to: LonLat = [fix.lon, fix.lat]
    this.queue = this.queue.then(async () => {
      if (!prev) {
        this.path.push(to)
        return
      }
      const from: LonLat = [prev.lon, prev.lat]
      let leg: Leg | null = null
      try {
        leg = await this.leg(from, to)
      } catch {
        leg = null
      }
      if (!leg) leg = { distanceM: haversineM(from[0], from[1], to[0], to[1]), coords: [from, to] }
      this.distanceM += leg.distanceM
      this.path.push(...leg.coords.slice(this.path.length ? 1 : 0))
    })
    return this.queue.then(() => true)
  }
}
