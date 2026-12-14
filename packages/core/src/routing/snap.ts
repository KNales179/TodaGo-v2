// Snapping a tapped point (or a GPS fix) onto the nearest usable road.
// Roads are indexed in a simple lon/lat grid; each two-way road is indexed once, through its "base" edge.
import { haversineM } from '../geo/distance.ts'
import type { Graph } from './graph-format.ts'

export interface SnapIndex {
  cellDeg: number
  minLon: number
  minLat: number
  cells: Map<number, number[]>
}

export interface Snap {
  /** The base edge the point lies on (for a two-way road, the lower-numbered of its two directions). */
  edge: number
  /** How far along that edge, 0..1, by length. */
  t: number
  lon: number
  lat: number
  distM: number
}

const M_PER_DEG = 111_320
const key = (cx: number, cy: number) => cx * 1_000_003 + cy

/** The edge a two-way road is indexed and snapped through. */
export const baseEdge = (g: Graph, e: number) => (g.edgeTwin[e] === -1 ? e : Math.min(e, g.edgeTwin[e]))

export function buildSnapIndex(g: Graph, cellDeg = 0.002): SnapIndex {
  let minLon = Infinity
  let minLat = Infinity
  for (let i = 0; i < g.nodeCount; i++) {
    minLon = Math.min(minLon, g.nodeLon(i))
    minLat = Math.min(minLat, g.nodeLat(i))
  }
  minLon -= cellDeg
  minLat -= cellDeg
  const cells = new Map<number, number[]>()
  for (let e = 0; e < g.edgeCount; e++) {
    if (baseEdge(g, e) !== e) continue
    const geom = g.edgeGeom(e)
    const seen = new Set<number>()
    for (let k = 1; k < geom.length; k++) {
      const [x0, x1] = [Math.min(geom[k - 1][0], geom[k][0]), Math.max(geom[k - 1][0], geom[k][0])]
      const [y0, y1] = [Math.min(geom[k - 1][1], geom[k][1]), Math.max(geom[k - 1][1], geom[k][1])]
      for (let cx = Math.floor((x0 - minLon) / cellDeg); cx <= Math.floor((x1 - minLon) / cellDeg); cx++)
        for (let cy = Math.floor((y0 - minLat) / cellDeg); cy <= Math.floor((y1 - minLat) / cellDeg); cy++) {
          const kk = key(cx, cy)
          if (seen.has(kk)) continue
          seen.add(kk)
          const list = cells.get(kk)
          if (list) list.push(e)
          else cells.set(kk, [e])
        }
    }
  }
  return { cellDeg, minLon, minLat, cells }
}

/** The nearest point on a road within maxDistM. `accept` limits which roads count (by base edge). */
export function snap(g: Graph, idx: SnapIndex, lon: number, lat: number, maxDistM = 300, accept?: (edge: number) => boolean): Snap | null {
  const kx = M_PER_DEG * Math.cos((lat * Math.PI) / 180)
  const ky = M_PER_DEG
  const dLon = maxDistM / kx
  const dLat = maxDistM / ky
  const candidates = new Set<number>()
  for (let cx = Math.floor((lon - dLon - idx.minLon) / idx.cellDeg); cx <= Math.floor((lon + dLon - idx.minLon) / idx.cellDeg); cx++)
    for (let cy = Math.floor((lat - dLat - idx.minLat) / idx.cellDeg); cy <= Math.floor((lat + dLat - idx.minLat) / idx.cellDeg); cy++)
      for (const e of idx.cells.get(key(cx, cy)) ?? []) if (!accept || accept(e)) candidates.add(e)

  let best: Snap | null = null
  let bestD2 = Infinity
  for (const e of candidates) {
    const geom = g.edgeGeom(e)
    // Work in local metres around the query point.
    const pts = geom.map(([x, y]) => [(x - lon) * kx, (y - lat) * ky] as const)
    const segLen: number[] = []
    let total = 0
    for (let k = 1; k < pts.length; k++) {
      const l = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])
      segLen.push(l)
      total += l
    }
    let along = 0
    for (let k = 1; k < pts.length; k++) {
      const [ax, ay] = pts[k - 1]
      const [bx, by] = pts[k]
      const l2 = (bx - ax) ** 2 + (by - ay) ** 2
      const s = l2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * (bx - ax) + ay * (by - ay)) / l2))
      const px = ax + s * (bx - ax)
      const py = ay + s * (by - ay)
      const d2 = px * px + py * py
      if (d2 < bestD2) {
        bestD2 = d2
        const t = total === 0 ? 0 : (along + s * segLen[k - 1]) / total
        best = { edge: e, t, lon: lon + px / kx, lat: lat + py / ky, distM: 0 }
      }
      along += segLen[k - 1]
    }
  }
  if (!best) return null
  best.distM = haversineM(lon, lat, best.lon, best.lat)
  return best.distM <= maxDistM ? best : null
}

/** Where a tricycle would pick this person up: the nearest pickup road (a main road, a named street, or any
 *  street inside a village) within maxDistM; failing that, the nearest road, so a trip always gets a fare. */
export function snapPickup(g: Graph, idx: SnapIndex, lon: number, lat: number, maxDistM = 300): Snap | null {
  return snap(g, idx, lon, lat, maxDistM, (e) => g.edgePickup(e)) ?? snap(g, idx, lon, lat, maxDistM)
}
