import type { GraphInput } from '../../src/routing/graph-format.ts'

// A 3×3 grid of roads ~100 m apart near Lucena, rows south→north (r), columns west→east (c).
// The middle row is a national highway (cost ×8). The east column's lower link is one-way, north only.
// Two extra nodes far to the east form an island that can't be reached.
export const LAT0 = 13.93
export const LON0 = 121.61
export const DLAT = 100 / 111_320
export const DLON = 100 / (111_320 * Math.cos((LAT0 * Math.PI) / 180))

export const nodeAt = (r: number, c: number): [number, number] => [LON0 + c * DLON, LAT0 + r * DLAT]
export const id = (r: number, c: number) => r * 3 + c

export function gridInput(): GraphInput {
  const nodes: [number, number][] = []
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) nodes.push(nodeAt(r, c))
  nodes.push([LON0 + 0.01, LAT0], [LON0 + 0.01 + DLON, LAT0]) // island: ids 9, 10

  const edges: GraphInput['edges'] = []
  let way = 1
  const add = (a: number, b: number, extra: Partial<GraphInput['edges'][number]> = {}) =>
    edges.push({ from: a, to: b, coords: [nodes[a], nodes[b]], oneway: 0, costFactor: 1, wayId: way++, ...extra })

  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 2; c++) add(id(r, c), id(r, c + 1), r === 1 ? { costFactor: 8 } : {})
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < 3; c++) add(id(r, c), id(r + 1, c), r === 0 && c === 2 ? { oneway: 1 } : {})
  add(9, 10)
  return { nodes, edges }
}
