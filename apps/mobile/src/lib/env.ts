// Where the API, the town pack and the latest-APK note live. EXPO_PUBLIC_* is inlined by Expo at bundle time. Without
// them the API is the computer running Expo (port 4000), and the pack and the APK note come from the GitHub repo, so
// every install (APK, Expo Go, browser) downloads the pack with nothing else running, like a hosted site.
import Constants from 'expo-constants'

/** The dev computer's address: Expo's host (native), else the page's host (web), else localhost. */
export function devHost(hostUri: string | null | undefined, webHostname: string | null | undefined): string {
  const fromExpo = hostUri?.split(':')[0]
  return fromExpo || webHostname || 'localhost'
}

const here = () => devHost(Constants.expoConfig?.hostUri, (globalThis as { location?: { hostname?: string } }).location?.hostname)
const trim = (url: string) => url.replace(/\/+$/, '')

// Expo inlines only the literal `process.env.EXPO_PUBLIC_*`, so they are read here and nowhere else.
export function apiBase(fromEnv: string | undefined = process.env.EXPO_PUBLIC_API_URL, host: string = here()): string {
  return fromEnv ? trim(fromEnv) : `http://${host}:4000`
}

/** The repo's files as GitHub serves them (open to any app or page). A push publishes a new pack or APK note. */
export const HOSTED = 'https://raw.githubusercontent.com/KNales179/TodaGo-v2/main'

/** The town pack's folder: EXPO_PUBLIC_PACK_URL holds the packs (one folder per town), else the repo's packs/. */
export function packBase(fromEnv: string | undefined = process.env.EXPO_PUBLIC_PACK_URL): string {
  return `${fromEnv ? trim(fromEnv) : `${HOSTED}/packs`}/lucena`
}

/** The note naming the latest APK and its link (release/android.json in the repo). */
export function releaseUrl(fromEnv: string | undefined = process.env.EXPO_PUBLIC_RELEASE_URL): string {
  return fromEnv ? trim(fromEnv) : `${HOSTED}/release/android.json`
}
