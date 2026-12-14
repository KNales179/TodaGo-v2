// Cuts the town's map out of the latest Protomaps world build, and fetches the label fonts the map needs.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { getPmtiles } from './get-pmtiles.ts'

// Latin, Latin Extended, punctuation, and letterlike symbols (Roman numerals in some names).
export const GLYPH_RANGES = ['0-255', '256-511', '8192-8447', '8448-8703']
export const FONTSTACKS = ['Noto Sans Regular', 'Noto Sans Medium']
const UA = { 'User-Agent': 'sakto-pack-build/0.1' }

/** bbox is [west, south, east, north]. */
export async function extractMap(out: string, bbox: [number, number, number, number], maxzoom = 15): Promise<string> {
  const res = await fetch('https://build-metadata.protomaps.dev/builds.json', { headers: UA })
  if (!res.ok) throw new Error(`Protomaps builds list: HTTP ${res.status}`)
  const builds = (await res.json()) as { key: string }[]
  const key = builds.map((b) => b.key).sort().at(-1)
  if (!key) throw new Error('Protomaps builds list is empty')

  const bin = await getPmtiles()
  mkdirSync(dirname(out), { recursive: true })
  console.log(`Extracting map from Protomaps build ${key} …`)
  execFileSync(bin, ['extract', `https://build.protomaps.com/${key}`, out, `--bbox=${bbox.join(',')}`, `--maxzoom=${maxzoom}`], {
    stdio: 'inherit',
  })
  return key
}

export async function downloadGlyphs(dir = resolve('packs/glyphs')): Promise<void> {
  for (const stack of FONTSTACKS) {
    for (const range of GLYPH_RANGES) {
      const file = join(dir, stack, `${range}.pbf`)
      if (existsSync(file)) continue
      const url = `https://protomaps.github.io/basemaps-assets/fonts/${encodeURIComponent(stack)}/${range}.pbf`
      const res = await fetch(url, { headers: UA })
      if (!res.ok) throw new Error(`Glyphs ${stack} ${range}: HTTP ${res.status}`)
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, Buffer.from(await res.arrayBuffer()))
    }
  }
}
