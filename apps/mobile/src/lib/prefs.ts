// Settings kept on the phone (spec §14): language, appearance, saved places and which tours were offered or seen
// (spec §16), in one small JSON file.
// A tiny store screens subscribe to with useSyncExternalStore.
import { File, Paths } from 'expo-file-system'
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
}

const DEFAULTS: Prefs = { lang: null, theme: 'system', saved: [], tourOffered: false, toursSeen: [] }
const file = () => new File(Paths.document, 'prefs.json')

let prefs: Prefs = DEFAULTS
const listeners = new Set<() => void>()

export const getPrefs = () => prefs
export function subscribePrefs(fn: () => void): () => void {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}

export async function loadPrefs(): Promise<Prefs> {
  try {
    const f = file()
    if (f.exists) prefs = { ...DEFAULTS, ...(JSON.parse(await f.text()) as Partial<Prefs>) }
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
    const f = file()
    if (!f.exists) f.create({ overwrite: true })
    await f.write(JSON.stringify(prefs))
  } catch {
    // A full disk loses a setting, never the app.
  }
}
