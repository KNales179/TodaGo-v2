// The Lucena town pack on the server (spec §13): loaded once with core's loadPack, so the server routes and
// prices with exactly the code and data the phone uses.
import { loadPack, type LoadedPack, type Ring } from '@todago/core'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const TOWN = 'lucena'
const cache = new Map<string, LoadedPack | null>()

/** The decoded pack in `packsDir`, or null when the folder has none. Loaded once per folder. */
export function serverPack(packsDir: string): LoadedPack | null {
  const dir = join(resolve(packsDir), TOWN)
  if (cache.has(dir)) return cache.get(dir)!
  let pack: LoadedPack | null = null
  if (existsSync(join(dir, 'roads.bin')) && existsSync(join(dir, 'boundary.json'))) {
    const buf = readFileSync(join(dir, 'roads.bin'))
    const names = join(dir, 'road-names.json')
    pack = loadPack({
      roadsBin: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
      boundary: JSON.parse(readFileSync(join(dir, 'boundary.json'), 'utf8')) as Ring[],
      roadNames: existsSync(names) ? JSON.parse(readFileSync(names, 'utf8')) : null,
    })
  }
  cache.set(dir, pack)
  return pack
}
