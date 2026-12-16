// The town pack on the phone (spec §14): what to do on open, the first download, and reading the installed pack.
import { downloadPack, installedPack, loadPack, readPackFile, type LoadedPack, type PackDeps, type PackManifest, type PackStorage, type Place, type Ring } from '@todago/core'

export type PackState = 'missing' | 'ready' | 'update'

/** What the open-time check found. Offline (no server answer) uses the installed pack as it is. */
export function packState(installed: PackManifest | null, server: { version: number } | null): PackState {
  if (!installed) return 'missing'
  return server && server.version !== installed.version ? 'update' : 'ready'
}

export class PackFailed extends Error {
  constructor(cause: unknown) {
    super(`pack download failed: ${(cause as Error)?.message ?? String(cause)}`)
    this.name = 'PackFailed'
    this.cause = cause
  }
}

/** The installed pack, downloading it first when there is none. A failed download leaves nothing half-installed. */
export async function ensurePack(deps: PackDeps, base: string): Promise<PackManifest> {
  const have = await installedPack(deps.storage)
  if (have) return have
  try {
    return await downloadPack(base, deps)
  } catch (err) {
    throw new PackFailed(err)
  }
}

export interface Town {
  manifest: PackManifest
  pack: LoadedPack
  places: Place[]
}

const decoder = new TextDecoder()
const json = <T>(b: Uint8Array | null): T | null => (b ? (JSON.parse(decoder.decode(b)) as T) : null)

/** Decodes the installed pack once for routing, search and the map; null when none is installed. */
export async function readTown(storage: PackStorage): Promise<Town | null> {
  const manifest = await installedPack(storage)
  if (!manifest) return null
  const [roads, boundary, names, places] = await Promise.all(
    ['roads.bin', 'boundary.json', 'road-names.json', 'places.json'].map((n) => readPackFile(storage, n)),
  )
  if (!roads || !boundary) return null
  const roadsBin = roads.buffer.slice(roads.byteOffset, roads.byteOffset + roads.byteLength) as ArrayBuffer
  return {
    manifest,
    pack: loadPack({ roadsBin, boundary: json<Ring[]>(boundary)!, roadNames: json(names) }),
    places: json<Place[]>(places) ?? [],
  }
}

/** The download's size for the first-open screen: `5.2 MB`; null until the manifest is known. */
export const sizeLabel = (bytes: number | null) => (bytes === null ? null : `${(bytes / 1024 / 1024).toFixed(1)} MB`)

/** A failed fetch (no connection, server unreachable) is "offline"; anything else is a broken download. */
export function downloadProblem(err: unknown): 'offline' | 'failed' {
  const cause = err instanceof PackFailed ? err.cause : err
  return cause instanceof TypeError ? 'offline' : 'failed'
}

/** A browser page served over plain http from a LAN address has no crypto.subtle, so no download could be checked. */
export const insecureWeb = (os: string, c: Crypto | undefined) => os === 'web' && !c?.subtle

/**
 * A fetch that gives up when the reply goes quiet for `ms` (a laptop asleep, Wi-Fi with no way out), failing as a
 * TypeError so the screen shows "offline" and Retry. With a streaming body each chunk restarts the clock; without one
 * (React Native) the whole reply has `ms` to arrive.
 */
export function stallFetch(ms: number, base: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const ctl = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = () => clearTimeout(timer)
    const arm = () => {
      stop()
      timer = setTimeout(() => ctl.abort(), ms)
    }
    const why = (err: unknown) => (ctl.signal.aborted ? new TypeError('download stalled') : err)
    arm()
    try {
      const res = await base(input, { ...init, signal: ctl.signal })
      if (!res.body) {
        const buf = await res.arrayBuffer()
        stop()
        return new Response(buf, { status: res.status, headers: res.headers })
      }
      const reader = res.body.getReader()
      arm()
      const body = new ReadableStream<Uint8Array>({
        async pull(c) {
          try {
            const { done, value } = await reader.read()
            if (done) {
              stop()
              c.close()
            } else {
              arm()
              c.enqueue(value)
            }
          } catch (err) {
            stop()
            c.error(why(err))
          }
        },
        cancel(reason) {
          stop()
          return reader.cancel(reason)
        },
      })
      return new Response(body, { status: res.status, headers: res.headers })
    } catch (err) {
      stop()
      throw why(err)
    }
  }
}
