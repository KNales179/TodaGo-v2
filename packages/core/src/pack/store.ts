// The town pack on the device: downloaded once, checked against the manifest's hashes, and swapped in only when
// complete. Ported from Sakto's src/pack/store.ts with storage and hashing made pluggable (spec §10): the phone
// passes Expo's file system and expo-crypto, tests pass memory and node:crypto.

/** Requests carrying this query skip any cache and go to the network. */
export const FRESH = 'fresh'

export interface PackManifest {
  town: string
  version: number
  builtAt: string
  osmDate: string
  files: Record<string, { bytes: number; sha256: string }>
  notes: string[]
}

export type PackArea = 'live' | 'staging'

export interface PackStorage {
  read(area: PackArea, name: string): Promise<Uint8Array | null>
  write(area: PackArea, name: string, bytes: Uint8Array): Promise<void>
  clear(area: PackArea): Promise<void>
}

export interface PackDeps {
  storage: PackStorage
  sha256Hex: (bytes: Uint8Array) => Promise<string>
  fetchImpl?: typeof fetch
  onProgress?: (fraction: number) => void
  /** Called with a file's name once it has downloaded and passed its check. */
  onFile?: (name: string) => void
}

const MANIFEST = 'manifest.json'
const fresh = (url: string, tag: string) => `${url}?${FRESH}=${tag}`
const encoder = new TextEncoder()
const decoder = new TextDecoder()

export async function installedPack(storage: PackStorage): Promise<PackManifest | null> {
  const bytes = await storage.read('live', MANIFEST)
  return bytes ? (JSON.parse(decoder.decode(bytes)) as PackManifest) : null
}

/** A file of the installed pack, or null when there is no pack or no such file. */
export const readPackFile = (storage: PackStorage, name: string) => storage.read('live', name)

export async function fetchManifest(base: string, fetchImpl: typeof fetch = fetch): Promise<PackManifest> {
  const res = await fetchImpl(fresh(`${base}/${MANIFEST}`, String(Date.now())), { cache: 'no-store' })
  if (!res.ok) throw new Error(`${MANIFEST}: HTTP ${res.status}`)
  return (await res.json()) as PackManifest
}

export const packBytes = (m: PackManifest) => Object.values(m.files).reduce((s, f) => s + f.bytes, 0)

async function readBody(res: Response, onBytes: (n: number) => void): Promise<Uint8Array> {
  const chunks: Uint8Array[] = []
  if (res.body) {
    const reader = res.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      onBytes(value.length)
    }
  } else {
    const b = new Uint8Array(await res.arrayBuffer())
    chunks.push(b)
    onBytes(b.length)
  }
  const bytes = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0))
  let at = 0
  for (const c of chunks) {
    bytes.set(c, at)
    at += c.length
  }
  return bytes
}

/** Downloads every file into staging, verifies it, then copies the pack into live (manifest last). */
export async function downloadPack(base: string, deps: PackDeps & { manifest?: PackManifest }): Promise<PackManifest> {
  const { storage, sha256Hex } = deps
  const fetchImpl = deps.fetchImpl ?? fetch
  const manifest = deps.manifest ?? (await fetchManifest(base, fetchImpl))
  const total = packBytes(manifest) || 1
  let done = 0
  deps.onProgress?.(0)

  await storage.clear('staging')
  try {
    for (const [name, info] of Object.entries(manifest.files)) {
      const res = await fetchImpl(fresh(`${base}/${name}`, info.sha256.slice(0, 12)), { cache: 'no-store' })
      if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`)
      const bytes = await readBody(res, (n) => {
        done += n
        deps.onProgress?.(Math.min(0.99, done / total))
      })
      if (bytes.length !== info.bytes || (await sha256Hex(bytes)) !== info.sha256) throw new Error(`${name} failed its check`)
      await storage.write('staging', name, bytes)
      deps.onFile?.(name)
    }

    for (const name of Object.keys(manifest.files)) {
      const bytes = await storage.read('staging', name)
      if (!bytes) throw new Error(`${name} went missing from staging`)
      await storage.write('live', name, bytes)
    }
    await storage.write('live', MANIFEST, encoder.encode(JSON.stringify(manifest)))
    deps.onProgress?.(1)
    return manifest
  } finally {
    await storage.clear('staging')
  }
}

/** The server's manifest if it differs from the installed pack, else null. */
export async function checkUpdate(base: string, deps: PackDeps): Promise<PackManifest | null> {
  const remote = await fetchManifest(base, deps.fetchImpl ?? fetch)
  const local = await installedPack(deps.storage)
  if (!local) return remote
  const same =
    remote.version === local.version &&
    Object.keys(remote.files).length === Object.keys(local.files).length &&
    Object.entries(remote.files).every(([n, f]) => local.files[n]?.sha256 === f.sha256)
  return same ? null : remote
}

export async function deletePack(storage: PackStorage): Promise<void> {
  await storage.clear('live')
  await storage.clear('staging')
}
