// Real Lucena points from the town pack, the same file core's tests read.
import { loadPack, type LngLat, type Ring } from '@todago/core'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const DIR = join('..', '..', 'packs', 'lucena')
const places: { name: string; lon: number; lat: number }[] = JSON.parse(readFileSync(join(DIR, 'places.json'), 'utf8'))

export const at = (name: string): LngLat => {
  const p = places.find((x) => x.name === name)
  if (!p) throw new Error(`no place ${name}`)
  return [p.lon, p.lat]
}
export const CENTRE: LngLat = [121.6172, 13.9318]
export const SM: LngLat = at('SM City Lucena')
export const PACIFIC: LngLat = at('Pacific Mall')

/** The pack, loaded independently of the server's loader, to check the server against core. */
const buf = readFileSync(join(DIR, 'roads.bin'))
export const testPack = loadPack({
  roadsBin: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
  boundary: JSON.parse(readFileSync(join(DIR, 'boundary.json'), 'utf8')) as Ring[],
  roadNames: JSON.parse(readFileSync(join(DIR, 'road-names.json'), 'utf8')),
})

/** A point `m` metres east of `p` (good enough near Lucena). */
export const east = (p: LngLat, m: number): LngLat => [p[0] + m / 108_000, p[1]]
export const north = (p: LngLat, m: number): LngLat => [p[0], p[1] + m / 110_600]
