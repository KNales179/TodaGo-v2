// Where the API and the town pack live. EXPO_PUBLIC_* is inlined by Expo at bundle time; without them, both default to
// the computer running Expo (the phone reaches it over Wi-Fi): the API on port 4000, the pack server on port 4100.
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

/** The town pack's folder: EXPO_PUBLIC_PACK_URL holds the packs (one folder per town). */
export function packBase(fromEnv: string | undefined = process.env.EXPO_PUBLIC_PACK_URL, host: string = here()): string {
  return `${fromEnv ? trim(fromEnv) : `http://${host}:4100`}/lucena`
}
