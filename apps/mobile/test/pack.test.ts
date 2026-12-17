import { installedPack, type PackArea, type PackManifest, type PackStorage } from '@todago/core'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ensurePack, PackFailed, readTown } from '../src/lib/pack/pack.logic.ts'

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

/** A pack server whose `stallOn` file sends its first bytes and then goes quiet, like a laptop that fell asleep. */
function stallingServer(stallOn: string) {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    const name = new URL(String(url)).pathname.split('/').pop()!
    const bytes = readFileSync(join(DIR, name))
    if (name !== stallOn) return new Response(bytes)
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new Uint8Array(bytes.subarray(0, 100)))
        init?.signal?.addEventListener('abort', () => c.error(new DOMException('aborted', 'AbortError')))
      },
    })
    return new Response(body)
  }) as typeof fetch
}

describe('stallFetch', () => {
  it('a download that goes quiet gives up as offline and installs nothing', async () => {
    const { stallFetch } = await import('../src/lib/pack/pack.logic.ts')
    const { downloadProblem } = await import('../src/lib/pack/pack.logic.ts')
    const storage = memory()
    const fetchImpl = stallFetch(30, stallingServer('map.pmtiles'))
    const err = await ensurePack({ storage, sha256Hex, fetchImpl }, 'http://packs/lucena').catch((e) => e)
    expect(err).toBeInstanceOf(PackFailed)
    expect(downloadProblem(err)).toBe('offline')
    expect(await installedPack(storage)).toBeNull()
  })

  it('a server that never answers gives up as offline', async () => {
    const { stallFetch, downloadProblem } = await import('../src/lib/pack/pack.logic.ts')
    const silent = ((_u: unknown, init?: RequestInit) =>
      new Promise((_r, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))) as typeof fetch
    const err = await stallFetch(30, silent)('http://packs/lucena/manifest.json').catch((e) => e)
    expect(downloadProblem(err)).toBe('offline')
  })

  it('a slow file that keeps sending arrives whole, even past the quiet limit', async () => {
    const { stallFetch } = await import('../src/lib/pack/pack.logic.ts')
    const slow = (async () =>
      new Response(
        new ReadableStream<Uint8Array>({
          async start(c) {
            for (let i = 0; i < 6; i++) {
              await new Promise((r) => setTimeout(r, 15))
              c.enqueue(new Uint8Array([i]))
            }
            c.close()
          },
        }),
      )) as typeof fetch
    const res = await stallFetch(40, slow)('http://packs/lucena/x')
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([0, 1, 2, 3, 4, 5])
  })

  it('without a streaming body (React Native) it still gives up when the reply never finishes', async () => {
    const { stallFetch, downloadProblem } = await import('../src/lib/pack/pack.logic.ts')
    const rn = (async (_u: unknown, init?: RequestInit) =>
      ({
        ok: true,
        status: 200,
        headers: new Headers(),
        body: null,
        arrayBuffer: () => new Promise((_r, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))),
      }) as unknown as Response) as typeof fetch
    const err = await stallFetch(30, rn)('http://packs/lucena/map.pmtiles').catch((e) => e)
    expect(downloadProblem(err)).toBe('offline')
  })
})

describe('insecureWeb', () => {
  it('a browser page without crypto.subtle (plain http on a LAN address) cannot check the download', async () => {
    const { insecureWeb } = await import('../src/lib/pack/pack.logic.ts')
    expect(insecureWeb('web', {} as Crypto)).toBe(true)
    expect(insecureWeb('web', undefined)).toBe(true)
    expect(insecureWeb('web', { subtle: {} } as Crypto)).toBe(false)
    expect(insecureWeb('android', undefined)).toBe(false)
  })
})

describe('refreshPack', () => {
  it('fetches a newer pack from the pack host on its own, with no API involved', async () => {
    const { refreshPack } = await import('../src/lib/pack/pack.logic.ts')
    const storage = memory()
    const old = { ...manifest, version: manifest.version - 1 }
    await storage.write('live', 'manifest.json', new TextEncoder().encode(JSON.stringify(old)))
    expect(await refreshPack({ storage, sha256Hex, fetchImpl: packServer() }, 'http://packs/lucena')).toBe(true)
    expect((await installedPack(storage))!.version).toBe(manifest.version)
  })

  it('does nothing when the installed pack is current, none is installed yet, or the host is unreachable', async () => {
    const { refreshPack } = await import('../src/lib/pack/pack.logic.ts')
    const storage = memory()
    expect(await refreshPack({ storage, sha256Hex, fetchImpl: packServer() }, 'http://packs/lucena')).toBe(false)
    expect(await installedPack(storage)).toBeNull()
    await ensurePack({ storage, sha256Hex, fetchImpl: packServer() }, 'http://packs/lucena')
    let fetched = 0
    const counting = (async (u: string | URL | Request) => (fetched++, packServer()(u))) as typeof fetch
    expect(await refreshPack({ storage, sha256Hex, fetchImpl: counting }, 'http://packs/lucena')).toBe(false)
    expect(fetched).toBe(1) // the manifest only
    const offline = (async () => {
      throw new TypeError('Network request failed')
    }) as typeof fetch
    expect(await refreshPack({ storage, sha256Hex, fetchImpl: offline }, 'http://packs/lucena')).toBe(false)
  })
})
