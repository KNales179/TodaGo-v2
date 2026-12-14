import { describe, expect, test } from 'vitest'
import { nearestStreets, osmToGraph, osmToPlaces, osmToVillages, roadNames, tricycleRule, type OsmElement } from '../osm-to-graph.ts'

describe('tricycleRule', () => {
  test.each([
    [{ highway: 'motorway' }, false],
    [{ highway: 'footway' }, false],
    [{ highway: 'steps' }, false],
    [{ highway: 'pedestrian' }, false],
    [{ highway: 'residential', access: 'private' }, false],
    [{ highway: 'residential', motor_vehicle: 'no' }, false],
    [{ building: 'yes' }, false],
    [{ highway: 'track' }, true],
    [{ highway: 'tertiary' }, true],
  ])('%o allowed: %s', (tags, allowed) => {
    expect(tricycleRule(tags).allowed).toBe(allowed)
  })

  test('national highways cost 8×, other roads 1×', () => {
    expect(tricycleRule({ highway: 'trunk' }).costFactor).toBe(8)
    expect(tricycleRule({ highway: 'primary', ref: 'N1' }).costFactor).toBe(8)
    expect(tricycleRule({ highway: 'primary', ref: 'N66;N1' }).costFactor).toBe(8)
    expect(tricycleRule({ highway: 'tertiary' }).costFactor).toBe(1)
  })

  // Drivers stay on the main road when a cut through side streets is barely shorter (P. Gomez → Enriquez,
  // not through Santo Rosario). The fare still uses the real distance driven.
  test('side streets cost 1.2× so the main road wins a near-tie', () => {
    for (const highway of ['residential', 'unclassified', 'service', 'living_street', 'track'])
      expect(tricycleRule({ highway }).costFactor, highway).toBe(1.2)
    for (const highway of ['primary', 'secondary', 'tertiary', 'tertiary_link'])
      expect(tricycleRule({ highway }).costFactor, highway).toBe(1)
  })

  // Drivers don't go into lanes and alleys to fetch a passenger: the meter starts on the main road.
  test.each([
    [{ highway: 'primary' }, true],
    [{ highway: 'secondary' }, true],
    [{ highway: 'tertiary' }, true],
    [{ highway: 'tertiary_link' }, true],
    [{ highway: 'unclassified' }, true],
    [{ highway: 'residential', name: 'Magallanes Street' }, true],
    [{ highway: 'residential' }, false],
    [{ highway: 'living_street' }, false],
    [{ highway: 'service', name: 'Shuttle Service' }, false],
    [{ highway: 'track' }, false],
  ])('%o is a pickup road: %s', (tags, pickup) => {
    expect(tricycleRule(tags).pickup).toBe(pickup)
  })

  test('one-way directions', () => {
    expect(tricycleRule({ highway: 'residential', oneway: 'yes' }).oneway).toBe(1)
    expect(tricycleRule({ highway: 'residential', oneway: '-1' }).oneway).toBe(-1)
    expect(tricycleRule({ highway: 'residential', junction: 'roundabout' }).oneway).toBe(1)
    expect(tricycleRule({ highway: 'residential' }).oneway).toBe(0)
  })
})

const node = (id: number, lon: number, lat: number, tags?: Record<string, string>): OsmElement => ({ type: 'node', id, lon, lat, tags })
const way = (id: number, nodes: number[], tags: Record<string, string>): OsmElement => ({ type: 'way', id, nodes, tags })

describe('osmToGraph', () => {
  // Three roads meeting at node 3; road 12 runs 1-2-3-4 and is split at 3.
  const osm = {
    elements: [
      node(1, 121.600, 13.930), node(2, 121.601, 13.930), node(3, 121.602, 13.930), node(4, 121.603, 13.930),
      node(5, 121.602, 13.931), node(6, 121.602, 13.929),
      way(12, [1, 2, 3, 4], { highway: 'residential' }),
      way(13, [3, 5], { highway: 'residential' }),
      way(14, [3, 6], { highway: 'footway' }),
    ],
  }

  test('splits roads where they meet and drops roads tricycles cannot use', () => {
    const g = osmToGraph(osm, { avoidWayIds: [] })
    expect(g.nodes.length).toBe(4) // 1, 3, 4, 5 — node 2 is a bend, node 6 only on the footway
    expect(g.edges.length).toBe(3) // 1-3 (with the bend), 3-4, 3-5
    const first = g.edges.find((e) => e.wayId === 12 && e.coords.length === 3)!
    expect(first.coords[1]).toEqual([121.601, 13.93])
  })

  test('drops ways the owner listed to avoid', () => {
    const g = osmToGraph(osm, { avoidWayIds: [13] })
    expect(g.edges.map((e) => e.wayId)).toEqual([12, 12])
  })
})

describe('roadNames', () => {
  // The names riders know a route by ("via Quezon Avenue"), for the roads in the network, in their own small file.
  const osm = {
    elements: [
      node(1, 121.600, 13.930), node(2, 121.601, 13.930), node(3, 121.602, 13.930), node(4, 121.603, 13.930),
      node(5, 121.602, 13.931), node(6, 121.602, 13.929), node(7, 121.604, 13.930),
      way(35, [4, 7], { highway: 'tertiary', name: 'Gomez Street' }),
      way(31, [1, 2, 3], { highway: 'primary', name: 'Quezon Avenue' }),
      way(32, [3, 4], { highway: 'primary', name: 'Quezon Avenue' }),
      way(33, [3, 5], { highway: 'residential' }),
      way(34, [3, 6], { highway: 'footway', name: 'Park Walk' }),
    ],
  }

  test('names each named road in the network once, by way id, and skips roads tricycles cannot use', () => {
    expect(roadNames(osmToGraph(osm, { avoidWayIds: [] }), osm)).toEqual({ names: ['Quezon Avenue', 'Gomez Street'], ways: [31, 0, 32, 0, 35, 1] })
  })
})

describe('osmToGraph pickup roads', () => {
  // The same unnamed lane shape twice: way 21 in the open, way 22 inside a village. Way 23 is a service road in the village.
  const osm = {
    elements: [
      node(1, 121.600, 13.930), node(2, 121.601, 13.930), node(5, 121.6005, 13.930),
      node(3, 121.600, 13.940), node(4, 121.601, 13.940), node(6, 121.6005, 13.940), node(7, 121.6005, 13.9405),
      way(21, [1, 5, 2], { highway: 'residential' }),
      way(22, [3, 6, 4], { highway: 'residential' }),
      way(23, [6, 7], { highway: 'service' }),
    ],
  }
  const village: [number, number][] = [[121.599, 13.939], [121.602, 13.939], [121.602, 13.941], [121.599, 13.941], [121.599, 13.939]]

  test('an unnamed lane is not a pickup road, but inside a village it is', () => {
    const g = osmToGraph(osm, { avoidWayIds: [] }, [[village]])
    const pickup = (wayId: number) => g.edges.filter((e) => e.wayId === wayId).map((e) => e.pickup)
    expect(pickup(21)).toEqual([false])
    expect(pickup(22)).toEqual([true, true])
  })

  test('a service road is never a pickup road, even in a village', () => {
    const g = osmToGraph(osm, { avoidWayIds: [] }, [[village]])
    expect(g.edges.filter((e) => e.wayId === 23).map((e) => e.pickup)).toEqual([false])
  })
})

describe('osmToVillages', () => {
  const square = (x: number, y: number) => [[x, y], [x + 0.001, y], [x + 0.001, y + 0.001], [x, y + 0.001], [x, y]].map(([lon, lat]) => ({ lon, lat }))
  test('named residential areas become villages; puroks and open ways do not', () => {
    const v = osmToVillages({
      elements: [
        { type: 'way', id: 1, tags: { landuse: 'residential', name: 'Citta Grande Subdivision' }, geometry: square(121.6, 13.93) },
        { type: 'way', id: 2, tags: { landuse: 'residential', name: 'Purok 3' }, geometry: square(121.61, 13.93) },
        { type: 'way', id: 3, tags: { landuse: 'residential', name: 'Not closed' }, geometry: square(121.62, 13.93).slice(0, 3) },
        {
          type: 'relation', id: 4, tags: { landuse: 'residential', name: 'SunRidge Ville' },
          members: [
            { type: 'way', ref: 10, role: 'outer', geometry: square(121.63, 13.93).slice(0, 3) },
            { type: 'way', ref: 11, role: 'outer', geometry: square(121.63, 13.93).slice(2) },
          ],
        },
      ],
    })
    expect(v.map((x) => x.name)).toEqual(['Citta Grande Subdivision', 'SunRidge Ville'])
    expect(v[1].rings).toHaveLength(1)
  })
})

describe('osmToPlaces', () => {
  test('named nodes and ways become places; ways at their centre', () => {
    const places = osmToPlaces({
      elements: [
        node(1, 121.6, 13.93, { name: 'Sari-sari ni Aling Nena', shop: 'convenience' }),
        node(2, 121.601, 13.931), node(3, 121.603, 13.931), node(4, 121.603, 13.933), node(5, 121.601, 13.933),
        way(20, [2, 3, 4, 5, 2], { name: 'Lucena City Hall', building: 'civic' }),
        node(6, 121.7, 13.9, { highway: 'traffic_signals' }),
      ],
    })
    expect(places).toHaveLength(2)
    const hall = places.find((p) => p.name === 'Lucena City Hall')!
    expect(hall.lon).toBeCloseTo(121.602, 6)
    expect(hall.lat).toBeCloseTo(13.932, 6)
    expect(places.find((p) => p.name.startsWith('Sari'))!.kind).toBe('convenience')
  })

  test('the same name within 50 m is kept once; barangays are marked', () => {
    const places = osmToPlaces({
      elements: [
        node(1, 121.6, 13.93, { name: 'Pacific Mall', shop: 'mall' }),
        node(2, 121.6001, 13.9301, { name: 'Pacific Mall', amenity: 'parking' }),
        { type: 'relation', id: 9, tags: { name: 'Ibabang Dupay', boundary: 'administrative', admin_level: '10' }, center: { lon: 121.61, lat: 13.95 } },
      ],
    })
    expect(places.filter((p) => p.name === 'Pacific Mall')).toHaveLength(1)
    expect(places.find((p) => p.name === 'Ibabang Dupay')!.kind).toBe('barangay')
  })
})

// Search shows where each place is, so the five Jollibees in town can be told apart.
describe('where each place is', () => {
  test('a branch name says where it is; otherwise its street address', () => {
    const places = osmToPlaces({
      elements: [
        node(1, 121.6, 13.93, { name: 'Jollibee', amenity: 'fast_food', branch: 'SM City Lucena', 'addr:street': 'Dalahican Road' }),
        node(2, 121.61, 13.94, { name: 'Jollibee', amenity: 'fast_food', 'addr:street': 'Quezon Avenue' }),
        node(3, 121.62, 13.95, { name: 'BDO', amenity: 'bank', branch: 'BDO' }),
      ],
    })
    expect(places.map((p) => p.near)).toEqual(['SM City Lucena', 'Quezon Avenue', undefined])
  })

  test('otherwise the nearest named street within 80 m; never for an area, never over what OSM says', () => {
    const roads = {
      elements: [
        node(10, 121.6, 13.93), node(11, 121.602, 13.93),
        way(30, [10, 11], { highway: 'primary', name: 'Quezon Avenue' }),
        node(12, 121.6, 13.9302), node(13, 121.602, 13.9302),
        way(31, [12, 13], { highway: 'service' }), // closer, but has no name
      ],
    }
    const out = nearestStreets(
      [
        { name: 'Sari-sari', kind: 'convenience', lon: 121.601, lat: 13.9303 }, // 33 m from Quezon Avenue
        { name: 'Far shop', kind: 'convenience', lon: 121.601, lat: 13.932 }, // 220 m away
        { name: 'Barangay 1', kind: 'barangay', lon: 121.601, lat: 13.9301 },
        { name: 'Jollibee', kind: 'fast_food', lon: 121.601, lat: 13.9301, near: 'SM City Lucena' },
      ],
      roads,
    )
    expect(out.map((p) => p.near)).toEqual(['Quezon Avenue', undefined, undefined, 'SM City Lucena'])
  })

  test('a place far from any street but inside a mall says the mall', () => {
    const out = nearestStreets(
      [
        { name: 'Pacific Mall', kind: 'mall', lon: 121.61, lat: 13.935 },
        { name: 'Jollibee', kind: 'fast_food', lon: 121.6108, lat: 13.935 }, // 86 m from the mall's centre
        { name: 'Lone stall', kind: 'fast_food', lon: 121.62, lat: 13.935 }, // a kilometre from anything
      ],
      { elements: [] },
    )
    expect(out.map((p) => p.near)).toEqual([undefined, 'Pacific Mall', undefined])
  })
})
