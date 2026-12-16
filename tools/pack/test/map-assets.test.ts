import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { addMapAssets } from '../map-assets.ts'

const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex')

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'todago-pack-'))
  const pack = join(root, 'lucena')
  const glyphs = join(root, 'glyphs')
  mkdirSync(pack)
  for (const stack of ['Noto Sans Regular', 'Noto Sans Medium']) {
    mkdirSync(join(glyphs, stack), { recursive: true })
    for (const r of ['0-255', '256-511', '8192-8447', '8448-8703']) writeFileSync(join(glyphs, stack, `${r}.pbf`), `${stack}/${r}`)
  }
  writeFileSync(join(pack, 'roads.bin'), 'roads')
  const manifest = { town: 'lucena', version: 1, builtAt: 'then', files: { 'roads.bin': { bytes: 5, sha256: sha('roads') } }, notes: ['old note'] }
  writeFileSync(join(pack, 'manifest.json'), JSON.stringify(manifest))
  return { pack, glyphs }
}

describe('addMapAssets', () => {
  it('adds the map page and the fonts to the pack, and bumps the version', () => {
    const { pack, glyphs } = fixture()
    const out = addMapAssets(pack, glyphs, '<!DOCTYPE html><p>map</p>')
    const written = JSON.parse(readFileSync(join(pack, 'manifest.json'), 'utf8'))
    expect(written).toEqual(out)
    expect(out.version).toBe(2)
    expect(out.builtAt).not.toBe('then')
    expect(Object.keys(out.files)).toHaveLength(10) // roads + map.html + 8 glyph files
    expect(out.files['roads.bin']).toEqual({ bytes: 5, sha256: sha('roads') })
    expect(out.files['map.html']!.sha256).toBe(sha('<!DOCTYPE html><p>map</p>'))
    const g = readFileSync(join(pack, 'glyph-noto-sans-medium-0-255.pbf'), 'utf8')
    expect(g).toBe('Noto Sans Medium/0-255')
    expect(out.files['glyph-noto-sans-medium-0-255.pbf']).toEqual({ bytes: g.length, sha256: sha(g) })
    expect(out.notes.at(-1)).toContain('Map page')
    expect(out.notes).toContain('old note')
  })

  it('does not pile up notes when run twice', () => {
    const { pack, glyphs } = fixture()
    addMapAssets(pack, glyphs, 'a')
    const out = addMapAssets(pack, glyphs, 'b')
    expect(out.version).toBe(3)
    expect(out.notes.filter((n) => n.startsWith('Map page'))).toHaveLength(1)
  })
})
