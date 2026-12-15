// The town pack bundled in the app (spec §16): every pack file but the map, as .pak assets, so a first open
// (and the phone demo) works with no server at all.
import type { PackManifest } from '@todago/core'

export const BUNDLED = ['roads.bin', 'road-names.json', 'places.json', 'boundary.json', 'fares.json'] as const
export type BundledName = (typeof BUNDLED)[number]

/** The asset name of a pack file: `road-names.json` → `road-names.pak`. Metro bundles .pak as an opaque asset. */
export const pakName = (name: string) => `${name.replace(/\.[^.]+$/, '')}.pak`

/** True when every file the bundled manifest names is present with its exact size and sha256. */
export async function bundledMatches(manifest: PackManifest, files: Record<string, Uint8Array>, sha: (b: Uint8Array) => Promise<string>): Promise<boolean> {
  const names = Object.keys(manifest.files)
  if (names.length === 0) return false
  for (const name of names) {
    const bytes = files[name]
    const want = manifest.files[name]!
    if (!bytes || bytes.length !== want.bytes || (await sha(bytes)) !== want.sha256) return false
  }
  return true
}
