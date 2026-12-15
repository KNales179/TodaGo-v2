// Builds the six sample TODAs (spec §16): each line is the road route through real Lucena places from the town
// pack, simplified to within 8 m. The places are real; the TODA names are invented. Run:
//   node packages/demo/scripts/build-todas.ts
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { distanceToLineM, haversineM, legRoute, loadPack, snap, type LngLat, type Ring } from '@todago/core'

const here = dirname(fileURLToPath(import.meta.url))
const PACK = join(here, '..', '..', '..', 'packs', 'lucena')
const OUT = join(here, '..', 'src', 'data', 'todas.ts')
const TOLERANCE_M = 8

interface PackPlace {
  name: string
  lon: number
  lat: number
}
const places: PackPlace[] = JSON.parse(readFileSync(join(PACK, 'places.json'), 'utf8'))
const bin = readFileSync(join(PACK, 'roads.bin'))
const pack = loadPack({
  roadsBin: bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer,
  boundary: JSON.parse(readFileSync(join(PACK, 'boundary.json'), 'utf8')) as Ring[],
})

/** A place by exact name, moved onto its nearest road; `near` picks between places that share a name. */
function place(name: string, near?: LngLat): { name: string; point: LngLat } {
  const all = places.filter((p) => p.name === name)
  if (!all.length) throw new Error(`no place named ${name}`)
  const best = near ? all.sort((a, b) => haversineM(a.lon, a.lat, ...near) - haversineM(b.lon, b.lat, ...near))[0]! : all[0]!
  const s = snap(pack.graph, pack.snapIndex, best.lon, best.lat, 300)
  if (!s) throw new Error(`no road near ${name}`)
  return { name, point: [round(s.lon), round(s.lat)] }
}
const round = (v: number) => Math.round(v * 1e6) / 1e6

/** Douglas-Peucker: keeps the points that matter for a line within `tol` metres of the original. */
function simplify(path: LngLat[], tol: number): LngLat[] {
  if (path.length < 3) return path
  let worst = 0
  let at = 0
  for (let i = 1; i < path.length - 1; i++) {
    const d = distanceToLineM(path[i]!, [path[0]!, path.at(-1)!])
    if (d > worst) {
      worst = d
      at = i
    }
  }
  if (worst <= tol) return [path[0]!, path.at(-1)!]
  return [...simplify(path.slice(0, at + 1), tol).slice(0, -1), ...simplify(path.slice(at), tol)]
}

/** The road route through the stops, in order. */
function line(name: string, isMain: boolean, through: { name: string; point: LngLat }[]) {
  const coords: LngLat[] = []
  for (let i = 1; i < through.length; i++) {
    const leg = legRoute(pack, through[i - 1]!.point, through[i]!.point).coords
    if (leg.length < 3) throw new Error(`${name}: no road route from ${through[i - 1]!.name} to ${through[i]!.name}`)
    coords.push(...(coords.length ? leg.slice(1) : leg))
  }
  const path = simplify(coords, TOLERANCE_M).map(([x, y]) => [round(x), round(y)] as LngLat)
  return { name, isMain, path, stops: through.slice(1) }
}

const grand = place('Lucena City Grand Central Terminal')
const gulang = place('Gulang-Gulang', [121.60979, 13.96075])
const todas = [
  {
    key: 'sampaguita',
    name: 'Sampaguita TODA',
    barangay: 'Ibabang Dupay',
    terminal: grand.point,
    zoneRadiusM: 150,
    lines: [
      line('Grand Terminal – SM City', true, [grand, place('Manuel S. Enverga University Foundation'), place('SM City Lucena Transport Terminal')]),
      line('Grand Terminal – New City Hall', false, [grand, place('New Lucena City Hall')]),
    ],
  },
  {
    key: 'narra',
    name: 'Narra TODA',
    barangay: 'Market View',
    terminal: place('Pacific Mall').point,
    zoneRadiusM: 120,
    lines: [line('Pacific Mall – Capitol', true, [place('Pacific Mall'), place('Saint Ferdinand Cathedral'), place('Quezon Provincial Capitol')])],
  },
  {
    key: 'ilang-ilang',
    name: 'Ilang-Ilang TODA',
    barangay: 'Dalahican',
    terminal: place('Dalahican Port Bus Terminal').point,
    zoneRadiusM: 150,
    lines: [
      line('Port – Market View', true, [place('Dalahican Port Bus Terminal'), place('Dalahican Elementary School'), place('Mayao Crossing'), place('Market View')]),
    ],
  },
  {
    key: 'molave',
    name: 'Molave TODA',
    barangay: 'Gulang-Gulang',
    terminal: gulang.point,
    zoneRadiusM: 100,
    lines: [
      line('Gulang-Gulang – Domoit', true, [gulang, place('Domoit'), place('Domoit Silangan')]),
      line('Gulang-Gulang – Grand Terminal', false, [gulang, grand]),
    ],
  },
  {
    key: 'kamagong',
    name: 'Kamagong TODA',
    barangay: 'Mayao Kanluran',
    terminal: place('Mayao Kanluran Gym').point,
    zoneRadiusM: 100,
    lines: [line('Mayao Kanluran – SM City', true, [place('Mayao Kanluran Gym'), place('Calmar Land'), place('SM City Lucena Parking')])],
  },
  {
    key: 'dama-de-noche',
    name: 'Dama de Noche TODA',
    barangay: 'Isabang',
    terminal: place('Supreme Lucena City Terminal').point,
    zoneRadiusM: 100,
    lines: [
      line('Supreme Terminal – Isabang', true, [place('Supreme Lucena City Terminal'), place('Lucena City Hall Annex Building'), place('Isabang', [121.58388, 13.94857])]),
    ],
  },
]

const body = `// Generated by scripts/build-todas.ts from the Lucena town pack (spec §16). Do not edit by hand.
import type { SampleToda } from '../todas.ts'

export const TODAS_DATA: SampleToda[] = ${JSON.stringify(todas)}
`
writeFileSync(OUT, body, { encoding: 'utf8' })
for (const t of todas) console.log(t.name, t.lines.map((l) => `${l.name}: ${l.path.length} pts`).join('; '))
