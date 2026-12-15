// The town pack bundled in the app (spec §16): the .pak copies must be the very bytes the server's manifest names.
import type { PackManifest } from '@todago/core'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BUNDLED, bundledMatches, pakName } from '../src/lib/pack/bundled.logic.ts'

const PACK = join(__dirname, '..', '..', '..', 'packs', 'lucena')
const ASSETS = join(__dirname, '..', 'assets', 'pack')
const server = JSON.parse(readFileSync(join(PACK, 'manifest.json'), 'utf8')) as PackManifest
const bundled = JSON.parse(readFileSync(join(ASSETS, 'manifest.pak'), 'utf8')) as PackManifest
const sha = async (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
const files = () => Object.fromEntries(BUNDLED.map((n) => [n, new Uint8Array(readFileSync(join(ASSETS, pakName(n))))]))

describe('the bundled town pack', () => {
  it('bundles every pack file but the map, under the same version', () => {
    expect(BUNDLED).not.toContain('map.pmtiles')
    expect(new Set(BUNDLED)).toEqual(new Set(Object.keys(server.files).filter((n) => n !== 'map.pmtiles')))
    expect(existsSync(join(ASSETS, 'map.pak'))).toBe(false)
    expect(bundled.version).toBe(server.version)
    expect(Object.keys(bundled.files).sort()).toEqual([...BUNDLED].sort())
  })

  it('each .pak has the bytes and sha256 the manifest names', async () => {
    const f = files()
    for (const n of BUNDLED) {
      expect(f[n]!.length).toBe(server.files[n]!.bytes)
      expect(await sha(f[n]!)).toBe(server.files[n]!.sha256)
    }
    expect(await bundledMatches(bundled, f, sha)).toBe(true)
  })

  it('refuses a copy that does not match', async () => {
    const f = files()
    f['fares.json'] = new Uint8Array([1, 2, 3])
    expect(await bundledMatches(bundled, f, sha)).toBe(false)
    const missing = files()
    delete missing['places.json']
    expect(await bundledMatches(bundled, missing, sha)).toBe(false)
  })
})
