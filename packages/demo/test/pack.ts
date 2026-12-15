// The real Lucena town pack, as core's tests read it.
import { loadPack, type Ring } from '@todago/core'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const DIR = join(__dirname, '..', '..', '..', 'packs', 'lucena')
const bin = readFileSync(join(DIR, 'roads.bin'))
export const pack = loadPack({
  roadsBin: bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer,
  boundary: JSON.parse(readFileSync(join(DIR, 'boundary.json'), 'utf8')) as Ring[],
})
