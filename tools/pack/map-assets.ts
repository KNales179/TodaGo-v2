// Adds the map page (map.html) and the place-name fonts to the town pack, then rewrites its manifest with their sizes
// and hashes and a new version, so phones download them with the rest. `pnpm pack:map` builds the page first.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { glyphFile, GLYPH_RANGES, GLYPH_STACKS } from '@todago/map-page/protocol'

interface Manifest {
  town: string
  version: number
  builtAt: string
  files: Record<string, { bytes: number; sha256: string }>
  notes: string[]
  [k: string]: unknown
}

const NOTE = 'Map page: MapLibre GL JS 6.22.0 with Sakto\'s style, and Noto Sans glyphs for place names.'

export function addMapAssets(packDir: string, glyphDir: string, html: string): Manifest {
  const manifest = JSON.parse(readFileSync(join(packDir, 'manifest.json'), 'utf8')) as Manifest
  const add = (name: string, bytes: Buffer) => {
    writeFileSync(join(packDir, name), bytes)
    manifest.files[name] = { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }
  }
  add('map.html', Buffer.from(html, 'utf8'))
  for (const stack of GLYPH_STACKS) for (const range of GLYPH_RANGES) add(glyphFile(stack, range), readFileSync(join(glyphDir, stack, `${range}.pbf`)))
  manifest.version += 1
  manifest.builtAt = new Date().toISOString()
  manifest.notes = [...(manifest.notes ?? []).filter((n) => !n.startsWith('Map page')), NOTE]
  writeFileSync(join(packDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  return manifest
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const packs = resolve(import.meta.dirname, '..', '..', 'packs')
  const html = readFileSync(resolve(import.meta.dirname, '..', '..', 'packages', 'map-page', 'dist', 'map.html'), 'utf8')
  const m = addMapAssets(join(packs, 'lucena'), join(packs, 'glyphs'), html)
  const total = Object.values(m.files).reduce((s, f) => s + f.bytes, 0)
  console.log(`packs/lucena: version ${m.version}, ${Object.keys(m.files).length} files, ${(total / 1024 / 1024).toFixed(1)} MB`)
}
