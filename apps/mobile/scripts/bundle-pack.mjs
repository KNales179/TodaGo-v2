// Copies the Lucena town pack into assets/pack as .pak files (spec §16), every file but the map, with a manifest
// that names only what is bundled. Run after a new pack is built: pnpm --filter @todago/mobile bundle:pack
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const PACK = join(here, '..', '..', '..', 'packs', 'lucena')
const OUT = join(here, '..', 'assets', 'pack')
const SKIP = new Set(['map.pmtiles'])
const pak = (name) => `${name.replace(/\.[^.]+$/, '')}.pak`

const manifest = JSON.parse(readFileSync(join(PACK, 'manifest.json'), 'utf8'))
mkdirSync(OUT, { recursive: true })
for (const f of readdirSync(OUT)) if (f.endsWith('.pak')) rmSync(join(OUT, f))

const files = {}
for (const [name, info] of Object.entries(manifest.files)) {
  if (SKIP.has(name)) continue
  const bytes = readFileSync(join(PACK, name))
  const sha = createHash('sha256').update(bytes).digest('hex')
  if (bytes.length !== info.bytes || sha !== info.sha256) throw new Error(`${name} does not match the pack manifest; rebuild the pack first`)
  writeFileSync(join(OUT, pak(name)), bytes)
  files[name] = info
}
writeFileSync(join(OUT, 'manifest.pak'), JSON.stringify({ ...manifest, files }, null, 2) + '\n')
console.log(`bundled ${Object.keys(files).length} files of pack v${manifest.version} into assets/pack`)
