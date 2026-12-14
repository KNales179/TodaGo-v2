import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadPack, type LngLat, type Ring } from '../../src/index.ts'

export const DIR = join('..', '..', 'packs', 'lucena')
const buf = readFileSync(join(DIR, 'roads.bin'))
export const pack = loadPack({
  roadsBin: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
  boundary: JSON.parse(readFileSync(join(DIR, 'boundary.json'), 'utf8')) as Ring[],
  roadNames: JSON.parse(readFileSync(join(DIR, 'road-names.json'), 'utf8')),
})
const places: { name: string; lon: number; lat: number }[] = JSON.parse(readFileSync(join(DIR, 'places.json'), 'utf8'))
export const at = (name: string): LngLat => {
  const p = places.find((x) => x.name === name)
  if (!p) throw new Error(`no place ${name}`)
  return [p.lon, p.lat]
}
export const CENTRE: LngLat = [121.6172, 13.9318]
