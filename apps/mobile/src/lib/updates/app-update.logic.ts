// The two kinds of app update, checked on every open. A code update (EAS Update, from expo.dev) changes the app's
// JavaScript and pictures and needs only a restart. A new APK is needed only for native changes; the repo's
// release/android.json names it, and older APKs offer the link. Both stay quiet when offline.

/** A release note: the latest APK's version (app.json "version") and its download link. */
export interface Release {
  version: string
  apk: string
}

/** True when `latest` is a higher dotted version than `installed`; never when the installed version is unknown. */
export function isNewer(installed: string | null | undefined, latest: string): boolean {
  if (!installed) return false
  const a = installed.split('.').map(Number)
  const b = latest.split('.').map(Number)
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0
    const y = b[i] ?? 0
    if (x !== y) return y > x
  }
  return false
}

export function readRelease(json: unknown): Release | null {
  if (!json || typeof json !== 'object') return null
  const { version, apk } = json as Record<string, unknown>
  if (typeof version !== 'string' || typeof apk !== 'string' || !apk.startsWith('https://')) return null
  return { version, apk }
}

/** The newer APK named by the release note, or null (current, no note, offline). */
export async function apkUpdate(installed: string | null | undefined, url: string, fetchImpl: typeof fetch = fetch): Promise<Release | null> {
  try {
    const res = await fetchImpl(`${url}?t=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) return null
    const release = readRelease(await res.json())
    return release && isNewer(installed, release.version) ? release : null
  } catch {
    return null
  }
}

/** The part of expo-updates used here. */
export interface CodeUpdates {
  isEnabled: boolean
  checkForUpdateAsync(): Promise<{ isAvailable: boolean }>
  fetchUpdateAsync(): Promise<{ isNew: boolean }>
}

/** Downloads a newer published code update; true when one is ready to start with a restart. Off in Expo Go. */
export async function codeUpdate(u: CodeUpdates): Promise<boolean> {
  if (!u.isEnabled) return false
  try {
    if (!(await u.checkForUpdateAsync()).isAvailable) return false
    return (await u.fetchUpdateAsync()).isNew
  } catch {
    return false
  }
}
