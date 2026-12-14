import { describe, expect, test } from 'vitest'
import { decodeGraph, encodeGraph } from '../../src/routing/graph-format.ts'
import { gridInput, id, nodeAt } from './fixtures.ts'

describe('graph format', () => {
  const input = gridInput()
  const g = decodeGraph(encodeGraph(input))

  test('keeps node coordinates to within 1e-6 degrees', () => {
    expect(g.nodeCount).toBe(11)
    for (let i = 0; i < input.nodes.length; i++) {
      expect(Math.abs(g.nodeLon(i) - input.nodes[i][0])).toBeLessThan(1e-6)
      expect(Math.abs(g.nodeLat(i) - input.nodes[i][1])).toBeLessThan(1e-6)
    }
  })

  test('two-way roads become two directed edges; one-way roads one', () => {
    // 6 horizontal + 6 vertical + island = 13 roads, one of them one-way → 25 directed edges
    expect(g.edgeCount).toBe(25)
  })

  test('edge length is the real length, cost is length × factor, geometry follows direction', () => {
    const outOf = (n: number) => Array.from({ length: g.firstEdge[n + 1] - g.firstEdge[n] }, (_, k) => g.firstEdge[n] + k)
    const e = outOf(id(0, 1)).find((x) => g.edgeTo[x] === id(0, 0))!
    expect(g.edgeLenM[e]).toBeGreaterThan(99.5)
    expect(g.edgeLenM[e]).toBeLessThan(100.5)
    expect(g.edgeCost[e]).toBeCloseTo(g.edgeLenM[e], 3)
    const geom = g.edgeGeom(e)
    expect(geom[0][0]).toBeCloseTo(nodeAt(0, 1)[0], 6)
    expect(geom[geom.length - 1][0]).toBeCloseTo(nodeAt(0, 0)[0], 6)

    const h = outOf(id(1, 0)).find((x) => g.edgeTo[x] === id(1, 1))!
    expect(g.edgeCost[h]).toBeCloseTo(g.edgeLenM[h] * 8, 2)
  })

  test('keeps which roads are pickup roads, in both directions', () => {
    const marked = gridInput()
    marked.edges.forEach((e, i) => (e.pickup = i === 0))
    const m = decodeGraph(encodeGraph(marked))
    const pickups = Array.from({ length: m.edgeCount }, (_, e) => e).filter((e) => m.edgePickup(e))
    expect(pickups.map((e) => m.edgeWayId[e])).toEqual([marked.edges[0].wayId, marked.edges[0].wayId])
  })

  test('the one-way link only runs north', () => {
    const fromSouth = Array.from({ length: g.firstEdge[id(0, 2) + 1] - g.firstEdge[id(0, 2)] }, (_, k) => g.edgeTo[g.firstEdge[id(0, 2)] + k])
    const fromNorth = Array.from({ length: g.firstEdge[id(1, 2) + 1] - g.firstEdge[id(1, 2)] }, (_, k) => g.edgeTo[g.firstEdge[id(1, 2)] + k])
    expect(fromSouth).toContain(id(1, 2))
    expect(fromNorth).not.toContain(id(0, 2))
  })
})
