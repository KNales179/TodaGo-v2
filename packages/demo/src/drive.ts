// Moving a trike along a road path at demo speed (spec §16), for the bot driver and the phone's simulations.
import { haversineM, lineLengthM, type LngLat } from '@todago/core'

export const DEMO_SPEED_MS = 10

export const pathLengthM = (path: LngLat[]): number => (path.length < 2 ? 0 : lineLengthM(path))

/** The point `metres` along the path, clamped to its ends. */
export function pointAlong(path: LngLat[], metres: number): LngLat {
  if (!path.length) throw new Error('empty path')
  if (metres <= 0 || path.length === 1) return path[0]!
  let left = metres
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!
    const b = path[i]!
    const seg = haversineM(a[0], a[1], b[0], b[1])
    if (left <= seg) {
      const f = seg === 0 ? 1 : left / seg
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
    }
    left -= seg
  }
  return path.at(-1)!
}
