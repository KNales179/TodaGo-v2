import { installedPack, type PackArea, type PackManifest, type PackStorage } from '@todago/core'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ensurePack, PackFailed, packState, readTown } from '../src/lib/pack/pack.logic.ts'

const DIR = join(__dirname, '../../../packs/lucena')
const sha256Hex = async (b: Uint8Array) => createHash('sha256').update(b).digest('hex')

function memory(): PackStorage {
  const areas: Record<PackArea, Map<string, Uint8Array>> = { live: new Map(), staging: new Map() }
  return {
    read: async (a, n) => areas[a].get(n) ?? null,
    write: async (a, n, b) => void areas[a].set(n, b),
    clear: async (a) => areas[a].clear(),
  }
}

/** Serves the real Lucena pack; `failOn` makes that file's request drop like a lost signal. */
function packServer(failOn?: string) {
  let failed = false
  return (async (url: string | URL | Request) => {
    const name = new URL(String(url)).pathname.split('/').pop()!
    if (name === failOn && !failed) {
      failed = true
      throw new TypeError('Network request failed')
    }
    return new Response(readFileSync(join(DIR, name)))
  }) as typeof fetch
}

const manifest = JSON.parse(readFileSync(join(DIR, 'manifest.json'), 'utf8')) as PackManifest

describe('packState', () => {
  it('missing with no pack, update when the server has another version, else ready', () => {
    expect(packState(null, { version: manifest.version })).toBe('missing')
    expect(packState(null, null)).toBe('missing')
    expect(packState(manifest, { version: manifest.version + 1 })).toBe('update')
    expect(packState(manifest, { version: manifest.version })).toBe('ready')
    expect(packState(manifest, null)).toBe('ready') // offline: use what we have
  })
})

describe('ensurePack', () => {
  it('a download that drops halfway installs nothing, and a retry installs the whole pack', async () => {
    const storage = memory()
    const second = Object.keys(manifest.files)[1]!
    const fetchImpl = packServer(second)
    const err = await ensurePack({ storage, sha256Hex, fetchImpl }, 'http://api/packs/lucena').catch((e) => e)
    expect(err).toBeInstanceOf(PackFailed)
    expect(await installedPack(storage)).toBeNull()
    const progress: number[] = []
    const got = await ensurePack({ storage, sha256Hex, fetchImpl, onProgress: (f) => progress.push(f) }, 'http://api/packs/lucena')
    expect(got.version).toBe(manifest.version)
    expect(progress.at(-1)).toBe(1)
    expect((await installedPack(storage))!.version).toBe(manifest.version)
  })

  it('does not download again when a pack is installed', async () => {
    const storage = memory()
    await ensurePack({ storage, sha256Hex, fetchImpl: packServer() }, 'http://api/packs/lucena')
    const never = (async () => {
      throw new Error('should not fetch')
    }) as typeof fetch
    expect((await ensurePack({ storage, sha256Hex, fetchImpl: never }, 'http://api/packs/lucena')).version).toBe(manifest.version)
  })
})

describe('readTown', () => {
  it('loads the routing pack and the places from the installed files, or null with none', async () => {
    const storage = memory()
    expect(await readTown(storage)).toBeNull()
    await ensurePack({ storage, sha256Hex, fetchImpl: packServer() }, 'http://api/packs/lucena')
    const town = (await readTown(storage))!
    expect(town.places.length).toBeGreaterThan(100)
    expect(town.pack.rings.length).toBeGreaterThan(0)
    expect(town.manifest.version).toBe(manifest.version)
  })
})

describe('download screen helpers', () => {
  it('labels the size in MB with one decimal', async () => {
    const { sizeLabel } = await import('../src/lib/pack/pack.logic.ts')
    expect(sizeLabel(5_452_595)).toBe('5.2 MB')
    expect(sizeLabel(null)).toBe(null)
  })
  it('tells no-connection apart from a broken download', async () => {
    const { downloadProblem, PackFailed } = await import('../src/lib/pack/pack.logic.ts')
    expect(downloadProblem(new TypeError('Network request failed'))).toBe('offline')
    expect(downloadProblem(new PackFailed(new TypeError('Failed to fetch')))).toBe('offline')
    expect(downloadProblem(new PackFailed(new Error('sha256 mismatch for roads.bin')))).toBe('failed')
    expect(downloadProblem(new Error('HTTP 500'))).toBe('failed')
  })
})
