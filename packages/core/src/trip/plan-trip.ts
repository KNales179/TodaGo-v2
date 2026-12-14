// Plan a tricycle trip on the offline Lucena pack: Sakto's router.worker.ts request logic, called directly.
// The phone and the server run this same code (spec §11).
import { pointInBoundary, type Ring } from '../geo/boundary.ts'
import { haversineM } from '../geo/distance.ts'
import type { LngLat } from '../geo/types.ts'
import { route } from '../routing/astar.ts'
import { decodeGraph, type Graph } from '../routing/graph-format.ts'
import { nameLookup, type RoadNames } from '../routing/names.ts'
import { routeOptions } from '../routing/options.ts'
import { buildSnapIndex, snap, snapPickup, type SnapIndex } from '../routing/snap.ts'

export interface LoadedPack {
  graph: Graph
  snapIndex: SnapIndex
  rings: Ring[]
  name: (wayId: number) => string | null
}

/** One way to go: the usual route, or another a driver might take, named by the street that sets it apart. */
export interface WayToGo {
  distanceM: number
  coords: LngLat[]
  via: string | null
}

export type TripPlan =
  /** distanceM and coords are the usual route's, options[0]; the other options follow it. */
  | { kind: 'route'; distanceM: number; coords: LngLat[]; pickup: LngLat; dropoff: LngLat; options: WayToGo[] }
  | { kind: 'outside' }
  | { kind: 'no-road' }
  | { kind: 'no-route' }

/** Decodes the pack once; reuse the result for every plan. A pack without road names routes the same. */
export function loadPack(files: { roadsBin: ArrayBuffer; boundary: Ring[]; roadNames?: RoadNames | null }): LoadedPack {
  const graph = decodeGraph(files.roadsBin)
  return { graph, snapIndex: buildSnapIndex(graph), rings: files.boundary, name: nameLookup(files.roadNames ?? null) }
}

export function planTrip(pack: LoadedPack, from: LngLat, to: LngLat): TripPlan {
  const { graph: g, snapIndex: idx, rings, name } = pack
  if (!pointInBoundary(rings, ...from) || !pointInBoundary(rings, ...to)) return { kind: 'outside' }
  // The meter starts where a tricycle would pick the person up (the nearest main road, unless they're in a
  // village), not where they are standing. The drop-off is the nearest road to where they're going.
  const a = snapPickup(g, idx, ...from)
  const b = snap(g, idx, ...to)
  if (!a || !b) return { kind: 'no-road' }
  const options = routeOptions(g, a, b, name).map(({ distanceM, coords, via }) => ({ distanceM, coords, via }))
  if (!options.length) return { kind: 'no-route' }
  const [usual] = options
  return { kind: 'route', distanceM: usual.distanceM, coords: usual.coords, pickup: usual.coords[0], dropoff: usual.coords[usual.coords.length - 1], options }
}

/** The road actually driven between two GPS fixes. Falls back to the straight line when the road route is
 *  implausibly long (a fix snapped to the wrong road) or there is no road nearby. */
export function legRoute(pack: LoadedPack, from: LngLat, to: LngLat): { distanceM: number; coords: LngLat[] } {
  const straight = haversineM(from[0], from[1], to[0], to[1])
  const line = { distanceM: straight, coords: [from, to] }
  const a = snap(pack.graph, pack.snapIndex, ...from, 60)
  const b = snap(pack.graph, pack.snapIndex, ...to, 60)
  if (!a || !b) return line
  const r = route(pack.graph, a, b, { byDistance: true })
  if (!r || r.distanceM > straight * 3 + 150) return line
  return { distanceM: r.distanceM, coords: r.coords }
}
