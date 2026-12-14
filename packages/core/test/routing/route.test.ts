import { describe, expect, test } from 'vitest'
import { decodeGraph, encodeGraph } from '../../src/routing/graph-format.ts'
import { buildSnapIndex, snap, snapPickup } from '../../src/routing/snap.ts'
import { route } from '../../src/routing/astar.ts'
import { DLAT, DLON, LAT0, LON0, nodeAt } from './fixtures.ts'
import { gridInput } from './fixtures.ts'

const g = decodeGraph(encodeGraph(gridInput()))
const idx = buildSnapIndex(g)
const at = (lon: number, lat: number) => {
  const s = snap(g, idx, lon, lat)
  if (!s) throw new Error(`no snap at ${lon},${lat}`)
  return s
}
const mid = (a: [number, number], b: [number, number], t = 0.5): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const usesHighway = (coords: [number, number][]) =>
  coords.some((p, i) => i > 0 && Math.abs(p[1] - (LAT0 + DLAT)) < 1e-6 && Math.abs(coords[i - 1][1] - (LAT0 + DLAT)) < 1e-6 && Math.abs(p[0] - coords[i - 1][0]) > 1e-6)

describe('route', () => {
  test('corner to corner goes around, not along the highway', () => {
    const r = route(g, at(...nodeAt(0, 0)), at(...nodeAt(2, 2)))!
    expect(r.distanceM).toBeGreaterThan(395)
    expect(r.distanceM).toBeLessThan(405)
    expect(usesHighway(r.coords)).toBe(false)
  })

  test('uses the highway when both ends are on it', () => {
    const r = route(g, at(...mid(nodeAt(1, 0), nodeAt(1, 1))), at(...mid(nodeAt(1, 1), nodeAt(1, 2))))!
    expect(r.distanceM).toBeGreaterThan(98)
    expect(r.distanceM).toBeLessThan(102)
    expect(usesHighway(r.coords)).toBe(true)
  })

  test('respects the one-way: going against it detours', () => {
    const withIt = route(g, at(...nodeAt(0, 2)), at(...nodeAt(2, 2)))!
    const against = route(g, at(...nodeAt(2, 2)), at(...nodeAt(0, 2)))!
    expect(withIt.distanceM).toBeLessThan(205)
    expect(against.distanceM).toBeGreaterThan(300)
  })

  test('two points on the same road give the straight partial distance', () => {
    const a = mid(nodeAt(0, 0), nodeAt(0, 1), 0.2)
    const b = mid(nodeAt(0, 0), nodeAt(0, 1), 0.7)
    const r = route(g, at(...a), at(...b))!
    expect(Math.abs(r.distanceM - 50)).toBeLessThan(1)
    const back = route(g, at(...b), at(...a))!
    expect(Math.abs(back.distanceM - 50)).toBeLessThan(1)
  })

  test('identical points give a zero-length route', () => {
    const p = mid(nodeAt(2, 0), nodeAt(2, 1), 0.3)
    expect(route(g, at(...p), at(...p))!.distanceM).toBeLessThan(0.01)
  })

  test('an unreachable island gives null', () => {
    expect(route(g, at(...nodeAt(0, 0)), at(LON0 + 0.01 + DLON / 2, LAT0))).toBeNull()
  })
})

describe('snap', () => {
  test('a point 50 m off a road snaps onto it', () => {
    const p = mid(nodeAt(2, 0), nodeAt(2, 1))
    const s = snap(g, idx, p[0], p[1] + DLAT / 2)!
    expect(Math.abs(s.distM - 50)).toBeLessThan(2)
    expect(Math.abs(s.lat - p[1])).toBeLessThan(1e-6)
  })

  test('a point 1 km from any road does not snap', () => {
    expect(snap(g, idx, LON0 - 10 * DLON, LAT0 - 10 * DLAT)).toBeNull()
  })
})

describe('snapPickup (the meter starts where a tricycle would pick you up)', () => {
  // Only the south row (row 0) is a main road.
  const marked = gridInput()
  for (const e of marked.edges) e.pickup = e.coords.every(([, lat]) => Math.abs(lat - LAT0) < 1e-9)
  const pg = decodeGraph(encodeGraph(marked))
  const pidx = buildSnapIndex(pg)

  test('skips a nearer side road for the main road', () => {
    const p = mid(nodeAt(1, 0), nodeAt(1, 1)) // on row 1, 100 m north of the main road
    const s = snapPickup(pg, pidx, p[0], p[1])!
    expect(Math.abs(s.lat - LAT0)).toBeLessThan(1e-6)
    expect(pg.edgePickup(s.edge)).toBe(true)
  })

  test('with no main road within 300 m, takes the nearest road', () => {
    const s = snapPickup(g, idx, ...mid(nodeAt(2, 0), nodeAt(2, 1)))! // the plain grid has no pickup roads
    expect(s.distM).toBeLessThan(1)
  })
})

describe('route by distance (trip mode measures what was driven)', () => {
  test('takes the highway when it is shorter, where the fare planner avoids it', () => {
    const a = at(...mid(nodeAt(1, 0), nodeAt(1, 1), 0.05))
    const b = at(...mid(nodeAt(1, 1), nodeAt(1, 2), 0.95))
    const planned = route(g, a, b)!
    const driven = route(g, a, b, { byDistance: true })!
    expect(driven.distanceM).toBeLessThan(planned.distanceM)
    expect(driven.distanceM).toBeCloseTo(190, -1)
    expect(driven.costM).toBeCloseTo(driven.distanceM, 6)
  })
})

describe('the road pieces a route runs on (for alternatives and names)', () => {
  // A road piece is both directions of the same stretch of road.
  const piece = (e: number) => (g.edgeTwin[e] < 0 ? e : Math.min(e, g.edgeTwin[e]))
  const sharedM = (r: { parts: { edge: number; a: number; b: number }[] }, other: { parts: { edge: number }[] }) => {
    const theirs = new Set(other.parts.map((p) => piece(p.edge)))
    return r.parts.reduce((s, p) => s + (theirs.has(piece(p.edge)) ? (p.b - p.a) * g.edgeLenM[p.edge] : 0), 0)
  }

  test('lists the pieces, which add up to its length, starting part-way along the first', () => {
    const r = route(g, at(...mid(nodeAt(0, 0), nodeAt(0, 1), 0.25)), at(...mid(nodeAt(2, 1), nodeAt(2, 2), 0.5)))!
    const sum = r.parts.reduce((s, p) => s + (p.b - p.a) * g.edgeLenM[p.edge], 0)
    expect(Math.abs(sum - r.distanceM)).toBeLessThan(0.01)
    expect(r.parts[0].a).toBeGreaterThan(0)
  })

  test('lists only stretches it travels, even from and to a junction', () => {
    for (const [a, b] of [[nodeAt(0, 0), nodeAt(2, 2)], [nodeAt(2, 2), nodeAt(0, 0)], [nodeAt(0, 1), nodeAt(2, 1)]] as const) {
      const r = route(g, at(...a), at(...b))!
      // Snapping onto a junction can leave a sliver of the next road, a rounding error long: not travelled.
      for (const p of r.parts) expect((p.b - p.a) * g.edgeLenM[p.edge]).toBeGreaterThan(0.01)
    }
  })

  test('two points on the same road are one piece', () => {
    const r = route(g, at(...mid(nodeAt(0, 0), nodeAt(0, 1), 0.2)), at(...mid(nodeAt(0, 0), nodeAt(0, 1), 0.7)))!
    expect(r.parts).toHaveLength(1)
  })

  test('a penalty on the roads of one route steers the next onto other roads of the same length', () => {
    const from = at(...nodeAt(0, 0))
    const to = at(...nodeAt(2, 2))
    const first = route(g, from, to)!
    const penalty = new Float32Array(g.edgeCount).fill(1)
    for (const p of first.parts) {
      penalty[p.edge] = 3
      if (g.edgeTwin[p.edge] >= 0) penalty[g.edgeTwin[p.edge]] = 3
    }
    const second = route(g, from, to, { penalty })!
    expect(sharedM(second, first)).toBeLessThan(1)
    expect(second.distanceM).toBeCloseTo(first.distanceM, 0)
  })
})
