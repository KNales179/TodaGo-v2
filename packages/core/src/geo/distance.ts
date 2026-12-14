const R = 6_371_008.8 // mean Earth radius, metres
const rad = (d: number) => (d * Math.PI) / 180

/** Great-circle distance in metres between two lon/lat points. */
export function haversineM(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const dLat = rad(lat2 - lat1)
  const dLon = rad(lon2 - lon1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)))
}

/** Length in metres of a lon/lat polyline. */
export function lineLengthM(coords: [number, number][]): number {
  let m = 0
  for (let i = 1; i < coords.length; i++) m += haversineM(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1])
  return m
}

/** Metres from a point to the nearest part of a lon/lat polyline, on a flat local projection (fine at town scale). */
export function distanceToLineM(p: [number, number], line: [number, number][]): number {
  if (!line.length) return Infinity
  const ky = (R * Math.PI) / 180
  const kx = ky * Math.cos(rad(p[1]))
  let ax = (line[0][0] - p[0]) * kx
  let ay = (line[0][1] - p[1]) * ky
  let best = Math.hypot(ax, ay)
  for (let i = 1; i < line.length; i++) {
    const bx = (line[i][0] - p[0]) * kx
    const by = (line[i][1] - p[1]) * ky
    const dx = bx - ax
    const dy = by - ay
    const len2 = dx * dx + dy * dy
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2))
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy))
    ax = bx
    ay = by
  }
  return best
}
