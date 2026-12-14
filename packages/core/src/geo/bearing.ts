import { haversineM } from './distance.ts'
import type { LngLat } from './types.ts'

const rad = (d: number) => (d * Math.PI) / 180

/** Metres between two points. */
export const distM = (a: LngLat, b: LngLat): number => haversineM(a[0], a[1], b[0], b[1])

/** Initial compass bearing from a to b, in [0, 360). 0 = north, 90 = east. */
export function bearingDeg(a: LngLat, b: LngLat): number {
  const [lo1, la1, lo2, la2] = [rad(a[0]), rad(a[1]), rad(b[0]), rad(b[1])]
  const y = Math.sin(lo2 - lo1) * Math.cos(la2)
  const x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(lo2 - lo1)
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}

/** Smallest angle between two bearings, in [0, 180]. */
export function angleDiffDeg(a: number, b: number): number {
  return 180 - Math.abs((Math.abs(a - b) % 360) - 180)
}
