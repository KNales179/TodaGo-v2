// Turns OpenStreetMap data into what a town pack needs: the tricycle road network and the searchable places.
import { assembleRings, pointInBoundary, type Ring } from '../../packages/core/src/geo/boundary.ts'
import { haversineM } from '../../packages/core/src/geo/distance.ts'
import { categoryOf } from '../../packages/core/src/places/categories.ts'
import type { GraphInput, GraphInputEdge } from '../../packages/core/src/routing/graph-format.ts'
import type { RoadNames } from '../../packages/core/src/routing/names.ts'

export interface OsmElement {
  type: 'node' | 'way' | 'relation'
  id: number
  lat?: number
  lon?: number
  nodes?: number[]
  tags?: Record<string, string>
  center?: { lat: number; lon: number }
  members?: { type: string; ref: number; role: string; geometry?: { lat: number; lon: number }[] }[]
  /** A way's points, from an Overpass `out geom` query. */
  geometry?: { lat: number; lon: number }[]
}

export interface Place {
  name: string
  kind: string
  lon: number
  lat: number
  alt?: string[]
  /** Where it is, to tell same-named places apart: its branch, its street, or the nearest named street. */
  near?: string
}

// Roads a tricycle can't use. (Plan list, plus pedestrian streets and other non-road "highways".)
const NOT_FOR_TRICYCLES = new Set([
  'motorway', 'motorway_link', 'footway', 'path', 'steps', 'cycleway', 'bridleway', 'construction', 'proposed',
  'platform', 'pedestrian', 'corridor', 'bus_guideway', 'raceway', 'elevator', 'via_ferrata', 'escape', 'abandoned',
])
const CLOSED = new Set(['no', 'private'])
const NATIONAL_REF = /(^|;)\s*N\d+/

// Roads a driver would rather not cut through when the main road is about as short.
const SIDE_STREETS = new Set(['residential', 'unclassified', 'service', 'living_street', 'track'])
export const SIDE_STREET_COST = 1.2
// Main roads a tricycle cruises and picks passengers up on. Named streets count too (the town-proper grid);
// unnamed lanes, alleys, driveways and service roads don't: a driver won't go in for a fare, except in a village.
const MAIN_ROADS = new Set(['trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified'])

export function tricycleRule(tags: Record<string, string>): {
  allowed: boolean
  oneway: 0 | 1 | -1
  costFactor: number
  pickup: boolean
} {
  const hw = tags.highway
  const allowed =
    !!hw &&
    !NOT_FOR_TRICYCLES.has(hw) &&
    tags.area !== 'yes' &&
    !CLOSED.has(tags.access ?? '') &&
    !CLOSED.has(tags.motor_vehicle ?? '') &&
    !CLOSED.has(tags.motorcycle ?? '')
  const national = hw === 'trunk' || hw === 'trunk_link' || NATIONAL_REF.test(tags.ref ?? '')
  const ow = tags.oneway
  const oneway: 0 | 1 | -1 =
    ow === 'yes' || ow === 'true' || ow === '1' ? 1 : ow === '-1' || ow === 'reverse' ? -1 : ow === 'no' ? 0 : tags.junction === 'roundabout' ? 1 : 0
  const costFactor = national ? 8 : SIDE_STREETS.has(hw) ? SIDE_STREET_COST : 1
  const pickup = MAIN_ROADS.has(hw) || (!!tags.name && hw !== 'service' && hw !== 'track')
  return { allowed, oneway, costFactor, pickup }
}

/** A road anyone can be picked up on inside a village or subdivision: tricycles go in. Driveways and service roads still don't count. */
const villageStreet = (tags: Record<string, string>) => tags.highway !== 'service' && tags.highway !== 'track'

/** `villages`: each village or subdivision as its rings (lon, lat). */
export function osmToGraph(osm: { elements: OsmElement[] }, overrides: { avoidWayIds: number[] }, villages: Ring[][] = []): GraphInput {
  const boxes = villages.map((rings) => {
    const pts = rings.flat()
    return { rings, w: Math.min(...pts.map((p) => p[0])), e: Math.max(...pts.map((p) => p[0])), s: Math.min(...pts.map((p) => p[1])), n: Math.max(...pts.map((p) => p[1])) }
  })
  const inVillage = ([lon, lat]: [number, number]) =>
    boxes.some((b) => lon >= b.w && lon <= b.e && lat >= b.s && lat <= b.n && pointInBoundary(b.rings, lon, lat))
  const middle = (c: [number, number][]): [number, number] => {
    const a = c[Math.floor((c.length - 1) / 2)]
    const b = c[Math.ceil((c.length - 1) / 2)]
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  }

  const coord = new Map<number, [number, number]>()
  for (const e of osm.elements) if (e.type === 'node' && e.lon !== undefined && e.lat !== undefined) coord.set(e.id, [e.lon, e.lat])

  const avoid = new Set(overrides.avoidWayIds)
  const usable = osm.elements.filter((e) => e.type === 'way' && e.nodes && e.tags && tricycleRule(e.tags).allowed)
  const ways = usable.filter((w) => !avoid.has(w.id))

  // A road is split wherever it ends or meets another usable road. Avoided roads still count, so editing
  // the avoid list doesn't reshape the rest of the network.
  const uses = new Map<number, number>()
  for (const w of usable) for (const id of w.nodes!) uses.set(id, (uses.get(id) ?? 0) + 1)
  const isJunction = (w: OsmElement, k: number) => k === 0 || k === w.nodes!.length - 1 || (uses.get(w.nodes![k]) ?? 0) > 1

  const index = new Map<number, number>()
  const nodes: [number, number][] = []
  const graphNode = (osmId: number) => {
    let i = index.get(osmId)
    if (i === undefined) {
      i = nodes.length
      index.set(osmId, i)
      nodes.push(coord.get(osmId)!)
    }
    return i
  }

  const edges: GraphInputEdge[] = []
  for (const w of ways) {
    const rule = tricycleRule(w.tags!)
    const ids = w.nodes!.filter((id) => coord.has(id))
    if (ids.length < 2) continue
    const wNodes = { ...w, nodes: ids }
    let start = 0
    for (let k = 1; k < ids.length; k++) {
      if (!isJunction(wNodes, k)) continue
      if (ids[start] !== ids[k]) {
        const coords = ids.slice(start, k + 1).map((id) => coord.get(id)!)
        edges.push({
          from: graphNode(ids[start]),
          to: graphNode(ids[k]),
          coords,
          oneway: rule.oneway,
          costFactor: rule.costFactor,
          wayId: w.id,
          pickup: rule.pickup || (villageStreet(w.tags!) && inVillage(middle(coords))),
        })
      }
      start = k
    }
  }
  return { nodes, edges }
}

/** The name of each named road in the network, for routes' "via …" labels: each name once, then (way id, name) pairs by way id. */
export function roadNames(graph: GraphInput, osm: { elements: OsmElement[] }): RoadNames {
  const inNetwork = new Set(graph.edges.map((e) => e.wayId))
  const named = osm.elements.filter((e) => e.type === 'way' && inNetwork.has(e.id) && e.tags?.name).sort((a, b) => a.id - b.id)
  const names: string[] = []
  const index = new Map<string, number>()
  const ways: number[] = []
  for (const w of named) {
    const name = w.tags!.name
    if (!index.has(name)) {
      index.set(name, names.length)
      names.push(name)
    }
    ways.push(w.id, index.get(name)!)
  }
  return { names, ways }
}

/** Villages and subdivisions (named residential areas) as rings. A purok is part of a barangay, not a village. */
export function osmToVillages(osm: { elements: OsmElement[] }): { name: string; rings: Ring[] }[] {
  const line = (g: { lat: number; lon: number }[]) => g.map((p) => [p.lon, p.lat] as [number, number])
  const out: { name: string; rings: Ring[] }[] = []
  for (const e of osm.elements) {
    const name = e.tags?.name
    if (!name || /^purok\b/i.test(name)) continue
    const parts =
      e.type === 'way' && e.geometry
        ? [line(e.geometry)]
        : (e.members ?? []).filter((m) => m.type === 'way' && m.role !== 'inner' && m.geometry).map((m) => line(m.geometry!))
    const rings = assembleRings(parts)
    if (rings.length) out.push({ name, rings })
  }
  return out
}

const PLACE_KEYS = ['place', 'amenity', 'shop', 'tourism', 'office', 'leisure', 'building'] as const

export function osmToPlaces(osm: { elements: OsmElement[] }): Place[] {
  const coord = new Map<number, [number, number]>()
  for (const e of osm.elements) if (e.type === 'node' && e.lon !== undefined && e.lat !== undefined) coord.set(e.id, [e.lon, e.lat])

  const places: Place[] = []
  for (const e of osm.elements) {
    const t = e.tags
    if (!t?.name) continue
    const barangay = t.boundary === 'administrative' && t.admin_level === '10'
    const key = PLACE_KEYS.find((k) => t[k])
    if (!barangay && !key) continue

    let at: [number, number] | undefined
    if (e.type === 'node' && e.lon !== undefined && e.lat !== undefined) at = [e.lon, e.lat]
    else if (e.center) at = [e.center.lon, e.center.lat]
    else if (e.nodes) {
      // Centre of the way's distinct points (a closed way repeats its first point).
      const pts = [...new Set(e.nodes)].map((id) => coord.get(id)).filter((p): p is [number, number] => !!p)
      if (pts.length) at = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]
    }
    if (!at) continue

    const kind = barangay ? 'barangay' : key === 'building' && t.building === 'yes' ? 'building' : t[key!]
    const alt = [t['name:en'], t['name:tl'], t.alt_name, t.old_name, t.short_name].filter((x): x is string => !!x && x !== t.name)
    const dupe = places.some((p) => p.name.toLowerCase() === t.name.toLowerCase() && haversineM(p.lon, p.lat, at![0], at![1]) < 50)
    if (dupe) continue
    const near = t.branch && t.branch !== t.name ? t.branch : t['addr:street']
    places.push({ name: t.name, kind, lon: at[0], lat: at[1], ...(alt.length ? { alt } : {}), ...(near ? { near } : {}) })
  }
  return places
}

/** Metres from a point to a segment, on a flat local projection (fine at town scale). */
function toSegmentM(lon: number, lat: number, a: [number, number], b: [number, number]): number {
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180)
  const ky = 110_540
  const [ax, ay] = [(a[0] - lon) * kx, (a[1] - lat) * ky]
  const [bx, by] = [(b[0] - lon) * kx, (b[1] - lat) * ky]
  const [dx, dy] = [bx - ax, by - ay]
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2))
  return Math.hypot(ax + t * dx, ay + t * dy)
}

const MALLS = new Set(['mall', 'department_store', 'marketplace'])

/**
 * For places OSM doesn't place on a street (no branch, no address), the nearest named road within `maxM`; failing
 * that, a mall or market within `mallM` of its centre (shops deep inside a big mall are far from every street).
 * Areas (barangays, villages) are left as they are: they aren't on one street.
 */
export function nearestStreets(places: Place[], roads: { elements: OsmElement[] }, maxM = 80, mallM = 120): Place[] {
  const malls = places.filter((p) => MALLS.has(p.kind))
  const coord = new Map<number, [number, number]>()
  for (const e of roads.elements) if (e.type === 'node' && e.lon !== undefined && e.lat !== undefined) coord.set(e.id, [e.lon, e.lat])
  const segments: { name: string; a: [number, number]; b: [number, number] }[] = []
  for (const e of roads.elements) {
    if (e.type !== 'way' || !e.tags?.highway || !e.tags.name || !e.nodes) continue
    for (let i = 1; i < e.nodes.length; i++) {
      const a = coord.get(e.nodes[i - 1])
      const b = coord.get(e.nodes[i])
      if (a && b) segments.push({ name: e.tags.name, a, b })
    }
  }
  return places.map((p) => {
    if (p.near || categoryOf(p.kind).group === 'area') return p
    let best = maxM
    let name: string | undefined
    for (const s of segments) {
      const d = toSegmentM(p.lon, p.lat, s.a, s.b)
      if (d < best) {
        best = d
        name = s.name
      }
    }
    if (!name) {
      let mallBest = mallM
      for (const m of malls) {
        const d = m.name === p.name ? Infinity : haversineM(p.lon, p.lat, m.lon, m.lat)
        if (d < mallBest) {
          mallBest = d
          name = m.name
        }
      }
    }
    return name && name !== p.name ? { ...p, near: name } : p
  })
}
