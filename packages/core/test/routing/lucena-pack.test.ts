// Checks the built Lucena pack against reality. Skipped until `npm run pack:lucena` has been run.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { haversineM } from '../../src/geo/distance.ts'
import { pointInBoundary, type Ring } from '../../src/geo/boundary.ts'
import { route } from '../../src/routing/astar.ts'
import { decodeGraph } from '../../src/routing/graph-format.ts'
import { nameLookup, type RoadNames } from '../../src/routing/names.ts'
import { routeOptions } from '../../src/routing/options.ts'
import { buildSnapIndex, snap, snapPickup } from '../../src/routing/snap.ts'

const DIR = join('..', '..', 'packs', 'lucena')
const built = existsSync(join(DIR, 'manifest.json'))
const read = (name: string) => readFileSync(join(DIR, name))
const CENTRE = { lon: 121.6172, lat: 13.9318 }

describe.skipIf(!built)('Lucena pack', () => {
  const manifest = built ? JSON.parse(read('manifest.json').toString()) : null
  const buf = built ? read('roads.bin') : Buffer.alloc(0)
  const g = built ? decodeGraph(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)) : null!
  const idx = built ? buildSnapIndex(g) : null!
  const places: { name: string; lon: number; lat: number }[] = built ? JSON.parse(read('places.json').toString()) : []

  it('every file matches its manifest hash', () => {
    for (const [name, f] of Object.entries(manifest.files) as [string, { bytes: number; sha256: string }][]) {
      const data = read(name)
      expect(data.length, name).toBe(f.bytes)
      expect(createHash('sha256').update(data).digest('hex'), name).toBe(f.sha256)
    }
  })

  it('the road network is one connected piece (≥ 95% of vertices)', () => {
    const parent = Array.from({ length: g.nodeCount }, (_, i) => i)
    const find = (i: number): number => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]]
      return i
    }
    for (let e = 0; e < g.edgeCount; e++) parent[find(g.edgeFrom[e])] = find(g.edgeTo[e])
    const size = new Map<number, number>()
    for (let i = 0; i < g.nodeCount; i++) size.set(find(i), (size.get(find(i)) ?? 0) + 1)
    expect(Math.max(...size.values()) / g.nodeCount).toBeGreaterThanOrEqual(0.95)
  })

  it('≥ 95% of places are within 300 m of a tricycle road', () => {
    const near = places.filter((p) => snap(g, idx, p.lon, p.lat, 300)).length
    expect(near / places.length).toBeGreaterThanOrEqual(0.95)
  })

  it("names the city's main roads, and only roads in the network", () => {
    const file: RoadNames = JSON.parse(read('road-names.json').toString())
    expect(file.names).toEqual(expect.arrayContaining(['Quezon Avenue', 'Maharlika Highway', 'Lucena Diversion Road', 'J. P. Rizal Street', 'M. L. Tagarao Street']))
    const inNetwork = new Set(g.edgeWayId)
    for (let i = 0; i < file.ways.length; i += 2) expect(inNetwork.has(file.ways[i]), String(file.ways[i])).toBe(true)
    // Most of the road length a route runs on has a name to show.
    const name = nameLookup(file)
    let named = 0
    let total = 0
    for (let e = 0; e < g.edgeCount; e++) {
      total += g.edgeLenM[e]
      if (name(g.edgeWayId[e])) named += g.edgeLenM[e]
    }
    expect(named / total).toBeGreaterThan(0.3)
  })

  it('offers other ways a driver might really take: named, different, shortest first, and not much longer', () => {
    const name = nameLookup(JSON.parse(read('road-names.json').toString()))
    const place = (re: RegExp) => places.find((p) => re.test(p.name))!
    const trips = [
      [/^Perez Park$/, /^SM City Lucena$/],
      [/Gulang-Gulang/i, /^SM City Lucena$/],
      [/Isabang/i, /^SM City Lucena$/],
      [/Ibabang Dupay/i, /^Perez Park$/],
    ]
    let offered = 0
    for (const [a, b] of trips) {
      const [from, to] = [place(a), place(b)]
      const [usual, ...others] = routeOptions(g, snapPickup(g, idx, from.lon, from.lat)!, snap(g, idx, to.lon, to.lat)!, name)
      offered += others.length
      const label = `${from.name} → ${to.name}`
      expect(usual.via, label).toBeTruthy()
      for (const o of others) {
        expect(o.via, label).toBeTruthy()
        expect(o.distanceM, `${label} via ${o.via}`).toBeLessThanOrEqual(usual.distanceM * 1.35)
        expect(o.costM, `${label} via ${o.via}`).toBeLessThanOrEqual(usual.costM * 1.4)
      }
      expect(others.map((o) => o.distanceM), label).toEqual([...others.map((o) => o.distanceM)].sort((x, y) => x - y))
      expect(new Set([usual, ...others].map((o) => o.via)).size, label).toBe(others.length + 1)
    }
    expect(offered).toBeGreaterThanOrEqual(4)
  })

  it('the boundary holds the city centre and not its neighbours', () => {
    const rings: Ring[] = JSON.parse(read('boundary.json').toString())
    expect(pointInBoundary(rings, CENTRE.lon, CENTRE.lat)).toBe(true)
    expect(pointInBoundary(rings, 121.59, 14.02)).toBe(false) // Tayabas
    expect(pointInBoundary(rings, 121.527, 13.963)).toBe(false) // Sariaya
  })

  it('routes from the city centre to SM City Lucena along real roads, off the national highway', () => {
    const sm = places.find((p) => /^SM City Lucena$/i.test(p.name))
    expect(sm, 'SM City Lucena in places.json').toBeTruthy()
    const a = snap(g, idx, CENTRE.lon, CENTRE.lat)!
    const b = snap(g, idx, sm!.lon, sm!.lat)!
    expect(a && b).toBeTruthy()
    const r = route(g, a, b)!
    expect(r).toBeTruthy()
    const straight = haversineM(a.lon, a.lat, b.lon, b.lat)
    expect(r.distanceM).toBeGreaterThanOrEqual(straight)
    expect(r.distanceM).toBeLessThanOrEqual(straight * 2.2) // downtown one-way loop
    expect(r.costM).toBeLessThanOrEqual(r.distanceM * 1.3)
  })
})
