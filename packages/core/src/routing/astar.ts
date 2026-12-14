// Shortest tricycle route between two snapped points, by A*.
// Costs are length × the road's cost factor (national highways cost more); the distance reported is the real length.
import { haversineM } from '../geo/distance.ts'
import type { Graph } from './graph-format.ts'
import type { Snap } from './snap.ts'

/** A stretch of one road: edge e between fractions a..b of its own length. */
export interface RoutePart {
  edge: number
  a: number
  b: number
}

export interface Route {
  distanceM: number
  costM: number
  coords: [number, number][]
  /** The stretches of road it runs on, in order. */
  parts: RoutePart[]
}

/** The part of a line between fractions a and b of its length (a ≤ b). */
export function cutLine(coords: [number, number][], a: number, b: number): [number, number][] {
  const lens: number[] = [0]
  for (let k = 1; k < coords.length; k++)
    lens.push(lens[k - 1] + haversineM(coords[k - 1][0], coords[k - 1][1], coords[k][0], coords[k][1]))
  const total = lens[lens.length - 1]
  const pointAt = (f: number): [number, number] => {
    const d = f * total
    for (let k = 1; k < coords.length; k++) {
      if (d <= lens[k] || k === coords.length - 1) {
        const seg = lens[k] - lens[k - 1]
        const s = seg === 0 ? 0 : Math.max(0, Math.min(1, (d - lens[k - 1]) / seg))
        return [coords[k - 1][0] + s * (coords[k][0] - coords[k - 1][0]), coords[k - 1][1] + s * (coords[k][1] - coords[k - 1][1])]
      }
    }
    return coords[0]
  }
  const out: [number, number][] = [pointAt(a)]
  for (let k = 1; k < coords.length - 1; k++) if (lens[k] > a * total && lens[k] < b * total) out.push(coords[k])
  out.push(pointAt(b))
  return out
}

/** A way into or out of a snapped point: along edge e between fractions a..b of its own geometry. */
interface Link {
  node: number
  edge: number
  a: number
  b: number
}

class MinHeap {
  private keys: number[] = []
  private vals: number[] = []
  get size() {
    return this.keys.length
  }
  push(k: number, v: number) {
    this.keys.push(k)
    this.vals.push(v)
    let i = this.keys.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (this.keys[p] <= this.keys[i]) break
      ;[this.keys[p], this.keys[i]] = [this.keys[i], this.keys[p]]
      ;[this.vals[p], this.vals[i]] = [this.vals[i], this.vals[p]]
      i = p
    }
  }
  pop(): number {
    const top = this.vals[0]
    const lastK = this.keys.pop()!
    const lastV = this.vals.pop()!
    if (this.keys.length) {
      this.keys[0] = lastK
      this.vals[0] = lastV
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        const r = l + 1
        let s = i
        if (l < this.keys.length && this.keys[l] < this.keys[s]) s = l
        if (r < this.keys.length && this.keys[r] < this.keys[s]) s = r
        if (s === i) break
        ;[this.keys[s], this.keys[i]] = [this.keys[i], this.keys[s]]
        ;[this.vals[s], this.vals[i]] = [this.vals[i], this.vals[s]]
        i = s
      }
    }
    return top
  }
}

/**
 * `byDistance`: plain shortest path, ignoring the highway penalty (trip mode measures what was actually driven).
 * `penalty`: a multiplier per edge (≥ 1), to steer a search off roads already used (alternative routes).
 */
export function route(g: Graph, from: Snap, to: Snap, opts: { byDistance?: boolean; penalty?: Float32Array } = {}): Route | null {
  const base = opts.byDistance ? g.edgeLenM : g.edgeCost
  const penalty = opts.penalty
  const cost = penalty ? base.map((c, e) => c * penalty[e]) : base
  const twinOf = (e: number) => g.edgeTwin[e]
  const partCost = (l: Link) => (l.b - l.a) * cost[l.edge]
  const partLen = (l: Link) => (l.b - l.a) * g.edgeLenM[l.edge]

  // Leaving the start point: forward along its edge, and backward along the twin if the road is two-way.
  const outLinks: Link[] = [{ node: g.edgeTo[from.edge], edge: from.edge, a: from.t, b: 1 }]
  if (twinOf(from.edge) !== -1) outLinks.push({ node: g.edgeTo[twinOf(from.edge)], edge: twinOf(from.edge), a: 1 - from.t, b: 1 })
  // Reaching the end point: arriving along its edge, or along the twin.
  const inLinks: Link[] = [{ node: g.edgeFrom[to.edge], edge: to.edge, a: 0, b: to.t }]
  if (twinOf(to.edge) !== -1) inLinks.push({ node: g.edgeFrom[twinOf(to.edge)], edge: twinOf(to.edge), a: 0, b: 1 - to.t })

  // Both points on the same road: the direct stretch between them, if the direction is allowed.
  let direct: Link | null = null
  if (from.edge === to.edge) {
    if (from.t <= to.t) direct = { node: -1, edge: from.edge, a: from.t, b: to.t }
    else if (twinOf(from.edge) !== -1) direct = { node: -1, edge: twinOf(from.edge), a: 1 - from.t, b: 1 - to.t }
  }

  const n = g.nodeCount
  const T = n // the virtual target
  const gCost = new Float64Array(n + 1).fill(Infinity)
  const prevEdge = new Int32Array(n + 1).fill(-2) // -1: reached from the start point; -2: not reached
  const prevNode = new Int32Array(n + 1).fill(-1)
  const startLinkOf = new Map<number, Link>()
  let endLink: Link | null = null
  const h = (i: number) => (i === T ? 0 : haversineM(g.nodeLon(i), g.nodeLat(i), to.lon, to.lat))
  const heap = new MinHeap()
  const inTarget = new Map<number, Link[]>()
  for (const l of inLinks) inTarget.set(l.node, [...(inTarget.get(l.node) ?? []), l])

  for (const l of outLinks) {
    const c = partCost(l)
    if (c < gCost[l.node]) {
      gCost[l.node] = c
      prevEdge[l.node] = -1
      startLinkOf.set(l.node, l)
      heap.push(c + h(l.node), l.node)
    }
  }
  if (direct) {
    gCost[T] = partCost(direct)
    heap.push(gCost[T], T)
  }

  const done = new Uint8Array(n + 1)
  while (heap.size) {
    const x = heap.pop()
    if (done[x]) continue
    done[x] = 1
    if (x === T) break
    for (const l of inTarget.get(x) ?? []) {
      const c = gCost[x] + partCost(l)
      if (c < gCost[T]) {
        gCost[T] = c
        endLink = l
        prevNode[T] = x
        heap.push(c, T)
      }
    }
    for (let e = g.firstEdge[x]; e < g.firstEdge[x + 1]; e++) {
      const y = g.edgeTo[e]
      const c = gCost[x] + cost[e]
      if (c < gCost[y]) {
        gCost[y] = c
        prevEdge[y] = e
        prevNode[y] = x
        heap.push(c + h(y), y)
      }
    }
  }
  if (gCost[T] === Infinity) return null

  if (!endLink) {
    // The direct stretch along one road won.
    const d = direct!
    return { distanceM: partLen(d), costM: partCost(d), coords: cutLine(g.edgeGeom(d.edge), d.a, d.b), parts: [{ edge: d.edge, a: d.a, b: d.b }] }
  }

  // Walk back from the target to the start point.
  const edges: number[] = []
  let x = prevNode[T]
  while (prevEdge[x] >= 0) {
    edges.push(prevEdge[x])
    x = prevNode[x]
  }
  edges.reverse()
  const startLink = startLinkOf.get(x)!
  let distanceM = partLen(startLink) + partLen(endLink)
  const coords: [number, number][] = [...cutLine(g.edgeGeom(startLink.edge), startLink.a, startLink.b)]
  for (const e of edges) {
    distanceM += g.edgeLenM[e]
    coords.push(...g.edgeGeom(e).slice(1))
  }
  coords.push(...cutLine(g.edgeGeom(endLink.edge), endLink.a, endLink.b).slice(1))
  // A start or end exactly at a junction leaves an empty stretch of the next road: not part of the ride.
  const parts: RoutePart[] = [startLink, ...edges.map((e) => ({ edge: e, a: 0, b: 1 })), endLink].filter((l) => l.b > l.a).map(({ edge, a, b }) => ({ edge, a, b }))
  return { distanceM, costM: gCost[T], coords, parts }
}
