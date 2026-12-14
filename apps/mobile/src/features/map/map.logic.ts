// The drawn map's geometry (spec §14): fit points to the screen with north up and metres square, and pick
// the pack's roads near the trip.
import type { LngLat, LoadedPack } from '@todago/core'

export interface Box {
  w: number
  s: number
  e: number
  n: number
}

export interface View {
  project(p: LngLat): [number, number]
  unproject(xy: [number, number]): LngLat
}

/** A box around the points, padded by `padDeg` on every side. */
export function boxAround(points: LngLat[], padDeg: number): Box {
  let w = Infinity
  let s = Infinity
  let e = -Infinity
  let n = -Infinity
  for (const [x, y] of points) {
    w = Math.min(w, x)
    e = Math.max(e, x)
    s = Math.min(s, y)
    n = Math.max(n, y)
  }
  return { w: w - padDeg, s: s - padDeg, e: e + padDeg, n: n + padDeg }
}

const MIN_SPAN_DEG = 0.004 // about 450 m: a single point still shows its street

/** Equirectangular with cos(latitude): every point fits inside `pad`, centred, north up. */
export function fitView(points: LngLat[], width: number, height: number, pad: number): View {
  const b = boxAround(points, 0)
  const midLat = (b.s + b.n) / 2
  const k = Math.cos((midLat * Math.PI) / 180)
  const cx = (b.w + b.e) / 2
  const cy = midLat
  const spanX = Math.max((b.e - b.w) * k, MIN_SPAN_DEG * k)
  const spanY = Math.max(b.n - b.s, MIN_SPAN_DEG)
  const scale = Math.min((width - 2 * pad) / spanX, (height - 2 * pad) / spanY)
  return {
    project: ([x, y]) => [width / 2 + (x - cx) * k * scale, height / 2 - (y - cy) * scale],
    unproject: ([px, py]) => [cx + (px - width / 2) / (k * scale), cy - (py - height / 2) / scale],
  }
}

/** Road lines that reach into the box, each two-way road once, at most `max`. */
export function roadsInBox(pack: LoadedPack, box: Box, max: number): LngLat[][] {
  const g = pack.graph
  const out: LngLat[][] = []
  for (let e = 0; e < g.edgeCount && out.length < max; e++) {
    const twin = g.edgeTwin[e]!
    if (twin >= 0 && twin < e) continue
    const a = g.edgeFrom[e]!
    const b = g.edgeTo[e]!
    const ax = g.nodeLon(a)
    const ay = g.nodeLat(a)
    const bx = g.nodeLon(b)
    const by = g.nodeLat(b)
    // Endpoints both off the same side: the road can't reach in (edges are street segments, not long arcs).
    if ((ax < box.w && bx < box.w) || (ax > box.e && bx > box.e) || (ay < box.s && by < box.s) || (ay > box.n && by > box.n)) continue
    out.push(g.edgeGeom(e) as LngLat[])
  }
  return out
}
