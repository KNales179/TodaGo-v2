// The messages between the app and the map page (spec: real map design). The app sends the pack's map files once
// (native: base64 in chunks through the WebView bridge; web: whole ArrayBuffers by postMessage), then the view.
import type { Mode } from '@todago/config'

export type LngLat = [number, number]
export interface MapLine {
  coords: LngLat[]
  role: 'route' | 'alt' | 'travelled'
}
export interface MapMarker {
  point: LngLat
  kind: 'pickup' | 'dropoff' | 'trike' | 'me'
}
export interface MapViewState {
  mode: Mode
  tilt: boolean
  centre: LngLat
  lines: MapLine[]
  markers: MapMarker[]
}

export type HostMsg =
  | { t: 'chunk'; name: string; part: number; parts: number; b64: string }
  | { t: 'bytes'; name: string; bytes: ArrayBuffer }
  | { t: 'view'; view: MapViewState }
export type PageMsg = { t: 'ready' } | { t: 'loaded' } | { t: 'press'; point: LngLat } | { t: 'error'; message: string }

export const GLYPH_STACKS = ['Noto Sans Regular', 'Noto Sans Medium'] as const
export const GLYPH_RANGES = ['0-255', '256-511', '8192-8447', '8448-8703'] as const

/** A font file's flat name in the pack: `Noto Sans Medium` + `0-255` → `glyph-noto-sans-medium-0-255.pbf`. */
export const glyphFile = (stack: string, range: string) => `glyph-${stack.toLowerCase().replace(/\s+/g, '-')}-${range}.pbf`

/** Every pack file the map page needs before it can draw. */
export const MAP_FILES: string[] = ['map.pmtiles', ...GLYPH_STACKS.flatMap((s) => GLYPH_RANGES.map((r) => glyphFile(s, r)))]

/** Sakto's 3D view. */
export const MAP_TILT = { pitch: 55, bearing: -17 } as const

export function chunkMessages(name: string, b64: string, size = 512 * 1024): HostMsg[] {
  const parts = Math.max(1, Math.ceil(b64.length / size))
  return Array.from({ length: parts }, (_, part) => ({ t: 'chunk' as const, name, part, parts, b64: b64.slice(part * size, (part + 1) * size) }))
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** Collects file messages; returns a file when its last part arrives (parts may come in any order). */
export function createAssembler() {
  const pending = new Map<string, string[]>()
  return {
    add(msg: HostMsg): { name: string; bytes: Uint8Array } | null {
      if (msg.t === 'bytes') return { name: msg.name, bytes: new Uint8Array(msg.bytes) }
      if (msg.t !== 'chunk') return null
      const parts = pending.get(msg.name) ?? new Array<string>(msg.parts)
      parts[msg.part] = msg.b64
      pending.set(msg.name, parts)
      for (let i = 0; i < msg.parts; i++) if (parts[i] === undefined) return null
      pending.delete(msg.name)
      return { name: msg.name, bytes: fromBase64(parts.join('')) }
    },
  }
}

/** Changes when the trip on the map changes (lines, which markers), not when a marker moves: the map re-fits then. */
export function fitKey(view: MapViewState): string {
  const lines = view.lines.map((l) => `${l.role}:${l.coords.length}:${l.coords[0]?.join(',')}:${l.coords.at(-1)?.join(',')}`)
  return JSON.stringify([lines, view.markers.map((m) => m.kind)])
}
