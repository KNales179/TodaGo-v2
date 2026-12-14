// "What if the driver goes another way?": the usual route plus up to two others that are really different and
// not much longer, each named by the street that sets it apart.
import { describe, expect, test } from 'vitest'
import { routeOptions } from '../../src/routing/options.ts'
import { decodeGraph, encodeGraph } from '../../src/routing/graph-format.ts'
import { buildSnapIndex, snap } from '../../src/routing/snap.ts'
import { gridInput, nodeAt } from './fixtures.ts'

const g = decodeGraph(encodeGraph(gridInput()))
const idx = buildSnapIndex(g)
const at = (p: [number, number]) => snap(g, idx, p[0], p[1])!

// The grid's streets by name, by way id in gridInput's order: rows south→north, then columns west→east.
const STREETS: Record<number, string> = {
  1: 'South Street', 2: 'South Street', 3: 'Highway', 4: 'Highway', 5: 'North Street', 6: 'North Street',
  7: 'West Street', 10: 'West Street', 8: 'Middle Street', 11: 'Middle Street', 9: 'East Street', 12: 'East Street',
}
const named = (wayId: number) => STREETS[wayId] ?? null

describe('routeOptions', () => {
  test('corner to corner: the usual route and two others, each named by its own street', () => {
    const options = routeOptions(g, at(nodeAt(0, 0)), at(nodeAt(2, 2)), named)
    expect(options).toHaveLength(3)
    expect(new Set(options.map((o) => o.via))).toEqual(new Set(['East Street', 'West Street', 'Middle Street']))
    for (const o of options) expect(o.distanceM).toBeCloseTo(400, -1)
  })

  test('the first option is the usual route', () => {
    const from = at(nodeAt(0, 0))
    const to = at(nodeAt(2, 2))
    const [first] = routeOptions(g, from, to, named)
    expect(first.costM).toBeLessThanOrEqual(Math.min(...routeOptions(g, from, to, named).map((o) => o.costM)))
  })

  test('no other option when every other way is much longer', () => {
    // Up the east side: any other way is twice as long or runs along the highway.
    const options = routeOptions(g, at(nodeAt(0, 2)), at(nodeAt(2, 2)), named)
    expect(options).toHaveLength(1)
  })

  test('without road names, the options are still offered, unnamed', () => {
    const options = routeOptions(g, at(nodeAt(0, 0)), at(nodeAt(2, 2)), () => null)
    expect(options).toHaveLength(3)
    for (const o of options) expect(o.via).toBeNull()
  })

  test('no route, no options', () => {
    expect(routeOptions(g, at(nodeAt(0, 0)), at([nodeAt(0, 0)[0] + 0.01, nodeAt(0, 0)[1]]), named)).toEqual([])
  })
})
