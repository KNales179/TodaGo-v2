// Builds the Lucena town pack in public/packs/lucena/: roads, road names, places, boundary, fares, map, and a manifest.
// Run: npm run pack:lucena   (Overpass answers are cached in data/cache/; delete them to refresh.)
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { assembleRings } from '../../packages/core/src/geo/boundary.ts'
import { LUCENA_2914 } from './lucena-2914.ts'
import { encodeGraph, type GraphInput } from '../../packages/core/src/routing/graph-format.ts'
import { extractMap, downloadGlyphs } from './map-tiles.ts'
import { nearestStreets, osmToGraph, osmToPlaces, osmToVillages, roadNames, type OsmElement } from './osm-to-graph.ts'
import { fetchOverpass } from './overpass.ts'

const TOWN = 'lucena'
const BOUNDARY_RELATION = 11124741
// south, west, north, east: the city's boundary box plus ~1 km.
const BBOX = [13.746, 121.545, 13.999, 121.705] as const
const OUT = resolve('packs', TOWN)
const CACHE = resolve('tools/pack/cache')
const box = BBOX.join(',')

const QUERIES = {
  roads: `[out:json][timeout:300];way["highway"](${box});out body;>;out skel qt;`,
  boundary: `[out:json][timeout:120];rel(${BOUNDARY_RELATION});out geom;`,
  // Villages and subdivisions, where tricycles go in to pick passengers up.
  villages: `[out:json][timeout:180];(
    way["landuse"="residential"]["name"](${box});
    rel["landuse"="residential"]["name"](${box});
    way["place"="neighbourhood"]["name"](${box});
    rel["place"="neighbourhood"]["name"](${box});
  );out geom;`,
  places: `[out:json][timeout:300];(
    nwr["name"]["place"](${box});
    nwr["name"]["amenity"](${box});
    nwr["name"]["shop"](${box});
    nwr["name"]["tourism"](${box});
    nwr["name"]["office"](${box});
    nwr["name"]["leisure"](${box});
    nwr["name"]["building"](${box});
    rel["boundary"="administrative"]["admin_level"="10"](${box});
  );out center tags;`,
}

type Osm = { elements: OsmElement[]; osm3s?: { timestamp_osm_base?: string } }

const overpass = (name: keyof typeof QUERIES) =>
  fetchOverpass(QUERIES[name], { cacheFile: join(CACHE, `${TOWN}-${name}.json`) }) as Promise<Osm>

/** Keeps the largest connected piece of the road network, plus any other piece over `minNodes` (islands, gated areas). */
export function keepConnected(g: GraphInput, minNodes = 50): { graph: GraphInput; largest: number; dropped: number } {
  const parent = g.nodes.map((_, i) => i)
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]]
    return i
  }
  for (const e of g.edges) parent[find(e.from)] = find(e.to)
  const size = new Map<number, number>()
  g.nodes.forEach((_, i) => size.set(find(i), (size.get(find(i)) ?? 0) + 1))
  const largest = Math.max(...size.values())
  const keep = (i: number) => {
    const s = size.get(find(i))!
    return s === largest || s > minNodes
  }
  const remap = new Map<number, number>()
  const nodes: [number, number][] = []
  g.nodes.forEach((n, i) => {
    if (keep(i)) {
      remap.set(i, nodes.length)
      nodes.push(n)
    }
  })
  const edges = g.edges.filter((e) => remap.has(e.from)).map((e) => ({ ...e, from: remap.get(e.from)!, to: remap.get(e.to)! }))
  return { graph: { nodes, edges }, largest, dropped: g.nodes.length - nodes.length }
}

async function main() {
  mkdirSync(OUT, { recursive: true })
  const overrides = JSON.parse(readFileSync(resolve('tools/pack/sources/lucena/overrides.json'), 'utf8')) as {
    pickups: unknown[]
    avoidWayIds: number[]
    notes: string[]
  }

  console.log('Overpass: roads, boundary, places …')
  const roads = await overpass('roads')
  const boundaryOsm = await overpass('boundary')
  const placesOsm = await overpass('places')
  const villagesOsm = await overpass('villages')

  // Roads → tricycle network.
  const villages = osmToVillages(villagesOsm)
  console.log(`Villages: ${villages.length}`)
  const raw = osmToGraph(roads, overrides, villages.map((v) => v.rings))
  const { graph, largest, dropped } = keepConnected(raw)
  writeFileSync(join(OUT, 'roads.bin'), Buffer.from(encodeGraph(graph)))
  console.log(`Roads: ${graph.nodes.length} vertices, ${graph.edges.length} edges; largest piece ${largest}; dropped ${dropped} stray vertices`)
  // Road names, for routes' "via …" labels. A file of its own, so packs without it still load.
  const names = roadNames(graph, roads)
  writeFileSync(join(OUT, 'road-names.json'), JSON.stringify(names))
  console.log(`Road names: ${names.names.length} names on ${names.ways.length / 2} roads`)

  // Boundary.
  const rel = boundaryOsm.elements.find((e) => e.type === 'relation')
  if (!rel?.members) throw new Error(`Boundary relation ${BOUNDARY_RELATION} came back empty`)
  const rings = assembleRings(
    rel.members.filter((m) => m.type === 'way' && m.geometry).map((m) => m.geometry!.map((p) => [p.lon, p.lat] as [number, number])),
  )
  if (!rings.length) throw new Error('Boundary did not close into a ring')
  const round6 = (x: number) => Math.round(x * 1e6) / 1e6
  writeFileSync(join(OUT, 'boundary.json'), JSON.stringify(rings.map((r) => r.map(([x, y]) => [round6(x), round6(y)]))))
  console.log(`Boundary: ${rings.length} ring(s), ${rings.reduce((s, r) => s + r.length, 0)} points`)

  // Places and fares.
  // Each place says where it is (branch, street address, or nearest named street), to tell same-named ones apart.
  const places = nearestStreets(osmToPlaces(placesOsm), roads).map((p) => ({ ...p, lon: round6(p.lon), lat: round6(p.lat) }))
  writeFileSync(join(OUT, 'places.json'), JSON.stringify(places))
  writeFileSync(join(OUT, 'fares.json'), JSON.stringify(LUCENA_2914, null, 2))
  const located = places.filter((p) => p.near).length
  console.log(`Places: ${places.length}, ${located} with where they are`)

  // Map and fonts.
  const mapFile = join(OUT, 'map.pmtiles')
  let mapBuild = 'kept existing map.pmtiles'
  if (!existsSync(mapFile) || process.argv.includes('--map')) {
    mapBuild = await extractMap(mapFile, [BBOX[1], BBOX[0], BBOX[3], BBOX[2]], 15)
  }
  await downloadGlyphs()

  // Manifest.
  const files: Record<string, { bytes: number; sha256: string }> = {}
  for (const name of ['roads.bin', 'road-names.json', 'places.json', 'boundary.json', 'fares.json', 'map.pmtiles']) {
    const buf = readFileSync(join(OUT, name))
    files[name] = { bytes: statSync(join(OUT, name)).size, sha256: createHash('sha256').update(buf).digest('hex') }
  }
  const manifest = {
    town: TOWN,
    version: 1,
    builtAt: new Date().toISOString(),
    osmDate: roads.osm3s?.timestamp_osm_base ?? 'unknown',
    files,
    notes: [
      `Roads: OSM highways a tricycle may use (no motorways, footways, paths, steps, pedestrian streets, or access=no/private); national highways (trunk or ref N…) cost 8× so short trips avoid them.`,
      `Routes prefer main roads: side streets (residential, unclassified, service) cost 1.2×, so a driver's main road wins a near-tie.`,
      `Pickup: the meter starts on the nearest main road (tertiary and up, unclassified, or any named street) within 300 m, not in an unnamed lane or alley; inside a village or subdivision (${villages.length} named residential areas in OSM, puroks excluded) any street counts.`,
      `Kept the largest connected road network plus pieces over 50 vertices.`,
      `Road names: ${names.names.length} OSM names on ${names.ways.length / 2} of the network's roads, for routes' "via …" labels.`,
      `Places: ${places.length}; ${located} say where they are (OSM branch, else street address, else the nearest named street within 80 m, else a mall or market within 120 m), so same-named places can be told apart.`,
      `Boundary: OSM relation ${BOUNDARY_RELATION}.`,
      `Map: Protomaps build ${mapBuild}, zoom ≤ 15.`,
      `Overrides: ${overrides.avoidWayIds.length} avoided way(s), ${overrides.pickups.length} pickup point(s).`,
      ...overrides.notes,
    ],
  }
  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2))
  for (const [name, f] of Object.entries(files)) console.log(`  ${name.padEnd(16)} ${(f.bytes / 1e6).toFixed(2)} MB`)
  console.log(`Pack written to ${OUT}`)
}

if (process.argv[1]?.endsWith('build-lucena.ts')) await main()
