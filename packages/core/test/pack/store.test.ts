import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { checkUpdate, deletePack, downloadPack, installedPack, readPackFile, type PackManifest } from '../../src/pack/store.ts'
import { MemoryStorage } from './memory-storage.ts'

const BASE = 'https://todago.test/packs/lucena'
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
const sha256Hex = async (b: Uint8Array) => sha(b)

function server(files: Record<string, Uint8Array<ArrayBuffer>>, version = 1, corrupt?: string, short?: string) {
  const manifest: PackManifest = {
    town: 'lucena', version, builtAt: '2026-12-09T00:00:00Z', osmDate: 'x', notes: [],
    files: Object.fromEntries(Object.entries(files).map(([n, b]) => [n, { bytes: b.length, sha256: sha(b) }])),
  }
  const fetchImpl = (async (url: string) => {
    const name = new URL(url).pathname.split('/').pop()!
    if (name === 'manifest.json') return new Response(JSON.stringify(manifest))
    if (name === short) return new Response(files[name].slice(1))
    const body = name === corrupt ? new Uint8Array(files[name].length) : files[name]
    return new Response(body)
  }) as unknown as typeof fetch
  return { manifest, fetchImpl }
}

const FILES = { 'roads.bin': new Uint8Array([1, 2, 3, 4]), 'map.pmtiles': new Uint8Array(5000).fill(7) }

describe('pack store', () => {
  it('downloads, verifies and installs the pack, manifest last', async () => {
    const storage = new MemoryStorage()
    const { fetchImpl } = server(FILES)
    const seen: number[] = []
    await downloadPack(BASE, { storage, sha256Hex, fetchImpl, onProgress: (p) => seen.push(p) })
    const live = storage.writes.filter((w) => w.area === 'live')
    expect(live.at(-1)?.name).toBe('manifest.json')
    expect(await readPackFile(storage, 'roads.bin')).toEqual(FILES['roads.bin'])
    expect(seen.at(-1)).toBe(1)
    expect(storage.areas.staging.size).toBe(0)
    expect((await installedPack(storage))?.version).toBe(1)
  })

  // The first-open screen ticks off each part of the download as it lands.
  it('reports each file once it has passed its check, in download order', async () => {
    const { fetchImpl } = server(FILES)
    const files: string[] = []
    await downloadPack(BASE, { storage: new MemoryStorage(), sha256Hex, fetchImpl, onFile: (name) => files.push(name) })
    expect(files).toEqual(['roads.bin', 'map.pmtiles'])
  })

  it('never reports a file that failed its check', async () => {
    const { fetchImpl } = server(FILES, 1, 'map.pmtiles')
    const files: string[] = []
    await expect(downloadPack(BASE, { storage: new MemoryStorage(), sha256Hex, fetchImpl, onFile: (name) => files.push(name) })).rejects.toThrow()
    expect(files).toEqual(['roads.bin'])
  })

  it('a corrupt file throws and leaves the installed pack alone', async () => {
    const storage = new MemoryStorage()
    await downloadPack(BASE, { storage, sha256Hex, fetchImpl: server(FILES).fetchImpl })
    await expect(downloadPack(BASE, { storage, sha256Hex, fetchImpl: server(FILES, 2, 'map.pmtiles').fetchImpl })).rejects.toThrow(/map\.pmtiles/)
    expect((await installedPack(storage))?.version).toBe(1)
    expect(storage.areas.staging.size).toBe(0)
  })

  it('a short file throws and leaves the installed pack alone', async () => {
    const storage = new MemoryStorage()
    await downloadPack(BASE, { storage, sha256Hex, fetchImpl: server(FILES).fetchImpl })
    await expect(downloadPack(BASE, { storage, sha256Hex, fetchImpl: server(FILES, 2, undefined, 'map.pmtiles').fetchImpl })).rejects.toThrow(/map\.pmtiles/)
    expect((await installedPack(storage))?.version).toBe(1)
    expect(await readPackFile(storage, 'map.pmtiles')).toEqual(FILES['map.pmtiles'])
    expect(storage.areas.staging.size).toBe(0)
  })

  it('sees an update only when the pack changed', async () => {
    const storage = new MemoryStorage()
    await downloadPack(BASE, { storage, sha256Hex, fetchImpl: server(FILES).fetchImpl })
    expect(await checkUpdate(BASE, { storage, sha256Hex, fetchImpl: server(FILES).fetchImpl })).toBeNull()
    expect((await checkUpdate(BASE, { storage, sha256Hex, fetchImpl: server(FILES, 2).fetchImpl }))?.version).toBe(2)
  })

  it('delete removes the pack', async () => {
    const storage = new MemoryStorage()
    await downloadPack(BASE, { storage, sha256Hex, fetchImpl: server(FILES).fetchImpl })
    await deletePack(storage)
    expect(await installedPack(storage)).toBeNull()
  })
})
