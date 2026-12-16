// Settings kept on the phone (spec §14): language, appearance, saved places and which tours were offered or seen
// (spec §16), in one small JSON file.
// A tiny store screens subscribe to with useSyncExternalStore.
import { readText, writeText } from './storage/text-store.ts'
import type { Lang } from './i18n/index.ts'
import type { SavedPlace } from './saved-places.ts'

export type ThemePref = 'system' | 'light' | 'dark'
export interface Prefs {
  lang: Lang | null
  theme: ThemePref
  saved: SavedPlace[]
  /** The welcome screen offers the tour once. */
  tourOffered: boolean
  /** Tours finished or skipped: entering the demo won't start these again. */
  toursSeen: string[]
  /** Sakto's 3D view on the map; flat by default. */
  mapTilt: boolean
}

const DEFAULTS: Prefs = { lang: null, theme: 'system', saved: [], tourOffered: false, toursSeen: [], mapTilt: false }
const FILE = 'prefs.json'

let prefs: Prefs = DEFAULTS
const listeners = new Set<() => void>()

export const getPrefs = () => prefs
export function subscribePrefs(fn: () => void): () => void {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}

export async function loadPrefs(): Promise<Prefs> {
  try {
    const text = await readText(FILE)
    prefs = text ? { ...DEFAULTS, ...(JSON.parse(text) as Partial<Prefs>) } : DEFAULTS
  } catch {
    prefs = DEFAULTS
  }
  listeners.forEach((fn) => fn())
  return prefs
}

export async function setPrefs(patch: Partial<Prefs>): Promise<void> {
  prefs = { ...prefs, ...patch }
  listeners.forEach((fn) => fn())
  try {
    await writeText(FILE, JSON.stringify(prefs))
  } catch {
    // A full disk loses a setting, never the app.
  }
}
