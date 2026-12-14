// "What if the driver goes another way?": the usual route, then up to two others a driver might take. Found by the
// penalty method: after each route is found, its roads cost more in the next search, so the search goes elsewhere.
// An alternative is kept when it is really different (most of its length on roads no other option uses) and not
// much costlier or longer than the usual route. Each option is named by the street that sets it apart from the others.
import { route, type Route } from './astar.ts'
import type { Graph } from './graph-format.ts'
import type { Snap } from './snap.ts'

export const MAX_ALTERNATIVES = 2
/** An alternative may run at most this share of its length on another option's roads. */
export const MAX_SHARED = 0.7
/** An alternative may cost at most this much more than the usual route (cost: length × the road's factor). */
export const MAX_COST_RATIO = 1.4
/** …and be at most this much longer: a driver won't go half as far again. */
export const MAX_LENGTH_RATIO = 1.35
const PENALTY = 1.6
const MAX_SEARCHES = 6
/** A route uses a road for naming only along a real stretch of it, not the few metres where it starts or ends. */
const USES_M = 15

export interface RouteOption extends Route {
  /** The street that sets this option apart, as in "via Quezon Avenue"; null when the pack has no names. */
  via: string | null
}

/** Both directions of a road are one piece of road. */
const piece = (g: Graph, e: number) => (g.edgeTwin[e] < 0 ? e : Math.min(e, g.edgeTwin[e]))
const partLen = (g: Graph, p: Route['parts'][number]) => (p.b - p.a) * g.edgeLenM[p.edge]

/** The share of r's length that runs on roads `other` also uses. */
function sharedShare(g: Graph, r: Route, other: Route): number {
  const theirs = new Set(other.parts.map((p) => piece(g, p.edge)))
  const shared = r.parts.reduce((s, p) => s + (theirs.has(piece(g, p.edge)) ? partLen(g, p) : 0), 0)
  return r.distanceM > 0 ? shared / r.distanceM : 1
}

/** The usual route first, then up to MAX_ALTERNATIVES others; empty when there is no route at all. */
export function routeOptions(g: Graph, from: Snap, to: Snap, name: (wayId: number) => string | null): RouteOption[] {
  const usual = route(g, from, to)
  if (!usual) return []
  const found: Route[] = [usual]
  const penalty = new Float32Array(g.edgeCount).fill(1)
  const avoid = (r: Route) => {
    for (const p of r.parts) {
      penalty[p.edge] *= PENALTY
      if (g.edgeTwin[p.edge] >= 0) penalty[g.edgeTwin[p.edge]] *= PENALTY
    }
  }
  avoid(usual)
  for (let i = 0; i < MAX_SEARCHES && found.length <= MAX_ALTERNATIVES; i++) {
    const next = route(g, from, to, { penalty })
    if (!next) break
    avoid(next)
    // The search's cost includes the penalties; judge it by its real cost.
    const r = { ...next, costM: next.parts.reduce((s, p) => s + (p.b - p.a) * g.edgeCost[p.edge], 0) }
    if (r.costM > usual.costM * MAX_COST_RATIO || r.distanceM > usual.distanceM * MAX_LENGTH_RATIO) continue
    if (found.some((o) => sharedShare(g, r, o) > MAX_SHARED)) continue
    found.push(r)
  }
  // The usual route first, then the others shortest first.
  const [first, ...others] = found
  return named(g, [first, ...others.sort((a, b) => a.distanceM - b.distanceM)], name)
}

/** Names each option by the named street with the most length on roads no other option uses, each name once. */
function named(g: Graph, routes: Route[], name: (wayId: number) => string | null): RouteOption[] {
  const taken = new Set<string>()
  return routes.map((r, i) => {
    const along = new Map<number, number>()
    for (const o of routes) if (o !== r) for (const p of o.parts) along.set(piece(g, p.edge), (along.get(piece(g, p.edge)) ?? 0) + partLen(g, p))
    const others = new Set([...along].filter(([, m]) => m >= USES_M).map(([k]) => k))
    const lengths = new Map<string, number>()
    for (const p of r.parts) {
      const n = others.has(piece(g, p.edge)) ? null : name(g.edgeWayId[p.edge])
      if (n) lengths.set(n, (lengths.get(n) ?? 0) + partLen(g, p))
    }
    const via = [...lengths].sort((a, b) => b[1] - a[1]).find(([n]) => !taken.has(n))?.[0] ?? null
    if (via) taken.add(via)
    return { ...r, via }
  })
}
