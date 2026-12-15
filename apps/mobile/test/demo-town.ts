// The real Lucena pack as the phone reads it (a Town), for the demo server's tests.
import { loadPack, type PackManifest, type Place, type Ring } from '@todago/core'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { manualScheduler } from '../src/lib/demo/clock.ts'
import type { Town } from '../src/lib/pack/pack.logic.ts'

const DIR = join(__dirname, '..', '..', '..', 'packs', 'lucena')
const read = (n: string) => readFileSync(join(DIR, n))
const bin = read('roads.bin')
export const town: Town = {
  manifest: JSON.parse(read('manifest.json').toString('utf8')) as PackManifest,
  pack: loadPack({ roadsBin: bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer, boundary: JSON.parse(read('boundary.json').toString('utf8')) as Ring[] }),
  places: JSON.parse(read('places.json').toString('utf8')) as Place[],
}

export const START = Date.parse('2026-12-16T04:00:00Z') // noon in Lucena
export const newClock = () => manualScheduler(START)
