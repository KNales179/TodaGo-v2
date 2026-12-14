// Route a trip on the offline Lucena road graph, then price it. The phone and the server run this same code.
import { quoteFare } from '../fare/quote.ts'
import type { FareInput, FareQuote } from '../fare/types.ts'
import type { LngLat } from '../geo/types.ts'
import { route, type Route } from '../routing/astar.ts'
import { decodeGraph, type Graph } from '../routing/graph-format.ts'
import { buildSnapIndex, snap, snapPickup, type SnapIndex } from '../routing/snap.ts'

export interface LoadedPack {
  graph: Graph
  snapIndex: SnapIndex
}

export type TripQuoteResult =
  | { ok: true; route: Route; quote: FareQuote }
  | { ok: false; error: 'no_road_near_pickup' | 'no_road_near_dest' | 'no_route' | 'invalid_distance' | 'invalid_party_size' }

/** Decodes the pack's roads.bin once; reuse the result for every quote. */
export function loadPack(roadsBin: ArrayBuffer): LoadedPack {
  const graph = decodeGraph(roadsBin)
  return { graph, snapIndex: buildSnapIndex(graph) }
}

export function quoteTrip(pack: LoadedPack, from: LngLat, to: LngLat, fare: Omit<FareInput, 'distanceKm'>): TripQuoteResult {
  const a = snapPickup(pack.graph, pack.snapIndex, from[0], from[1])
  if (!a) return { ok: false, error: 'no_road_near_pickup' }
  const b = snap(pack.graph, pack.snapIndex, to[0], to[1])
  if (!b) return { ok: false, error: 'no_road_near_dest' }
  const r = route(pack.graph, a, b)
  if (!r) return { ok: false, error: 'no_route' }
  const priced = quoteFare({ ...fare, distanceKm: r.distanceM / 1000 })
  if (!priced.ok) return priced
  return { ok: true, route: r, quote: priced.quote }
}
