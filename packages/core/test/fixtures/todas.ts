import type { LngLat, TodaLine } from '../../src/index.ts'

// A line running ~2.2 km east from [121.6000, 13.9300]; 0.001° of longitude ≈ 108 m here.
export const EAST_LINE: LngLat[] = Array.from({ length: 21 }, (_, i) => [121.6 + 0.001 * i, 13.93] as LngLat)

export const todaA = (over: Partial<TodaLine> = {}): TodaLine => ({
  id: 'A',
  active: true,
  terminal: [121.6, 13.93],
  radiusMeters: 0,
  lines: [EAST_LINE],
  // Final stop at the line's end; a served stop 334 m north of the line.
  stops: [
    [121.62, 13.93],
    [121.61, 13.933],
  ],
  ...over,
})

export const todaB = (): TodaLine => ({ ...todaA(), id: 'B', terminal: [121.61, 13.93] })
