import type { PackArea, PackStorage } from '../../src/pack/store.ts'

/** PackStorage in memory, recording every write in order so tests can check the manifest goes last. */
export class MemoryStorage implements PackStorage {
  areas: Record<PackArea, Map<string, Uint8Array>> = { live: new Map(), staging: new Map() }
  writes: { area: PackArea; name: string }[] = []

  async read(area: PackArea, name: string) {
    return this.areas[area].get(name) ?? null
  }
  async write(area: PackArea, name: string, bytes: Uint8Array) {
    this.areas[area].set(name, bytes)
    this.writes.push({ area, name })
  }
  async clear(area: PackArea) {
    this.areas[area].clear()
  }
}
