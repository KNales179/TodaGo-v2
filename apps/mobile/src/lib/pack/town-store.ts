// The decoded town pack, read once per app open and shared by search, planning and the map.
import { buildSearch, checkUpdate, downloadPack, fetchManifest, installedPack, type PlaceSearch } from '@todago/core'
import { useSyncExternalStore } from 'react'
import { packBase } from '../env.ts'
import { fsPackStorage, sha256Hex } from './fs-storage'
import { ensurePack, packState, readTown, stallFetch, type Town } from './pack.logic.ts'

export const PACK_BASE = () => packBase()
/** A download that sends nothing for this long gives up as offline instead of freezing the bar. */
const STALL_MS = 60_000
const fetchImpl = stallFetch(STALL_MS)
const deps = () => ({ storage: fsPackStorage, sha256Hex, fetchImpl })

let town: Town | null = null
const listeners = new Set<() => void>()
const set = (t: Town | null) => {
  town = t
  listeners.forEach((fn) => fn())
}
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}

export const getTown = () => town

let search: { for: Town; search: PlaceSearch } | null = null
/** The place search over the installed pack, built once on first use. */
export function getSearch(): PlaceSearch | null {
  if (!town) return null
  if (search?.for !== town) search = { for: town, search: buildSearch(town.places) }
  return search.search
}
export const useTown = () => useSyncExternalStore(subscribe, getTown)

/** Reads the installed pack; false when there is none yet. */
export async function openTown(): Promise<boolean> {
  set(await readTown(fsPackStorage))
  return town !== null
}

/** The whole pack's size in bytes, from the pack server's manifest. Throws when it can't be reached. */
export async function townSize(): Promise<number> {
  const m = await fetchManifest(PACK_BASE(), fetchImpl)
  return Object.values(m.files).reduce((sum, f) => sum + f.bytes, 0)
}

/** First-open download, then read. Throws PackFailed. */
export async function downloadTown(onProgress: (f: number) => void): Promise<void> {
  await ensurePack({ ...deps(), onProgress }, PACK_BASE())
  set(await readTown(fsPackStorage))
}

/** On every open: a newer pack downloads quietly and is read on the next open, never mid-ride. */
export async function refreshTownQuietly(server: { version: number } | null): Promise<void> {
  const installed = await installedPack(fsPackStorage)
  if (packState(installed, server) !== 'update') return
  const manifest = await checkUpdate(PACK_BASE(), deps())
  if (manifest) await downloadPack(PACK_BASE(), { ...deps(), manifest })
}
