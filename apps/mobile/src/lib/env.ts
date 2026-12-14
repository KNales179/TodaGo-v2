// Where the API lives. EXPO_PUBLIC_* is inlined by Expo at bundle time; 10.0.2.2 is the PC as the Android emulator sees it.
export const DEFAULT_API = 'http://10.0.2.2:4000'

// Expo inlines only the literal `process.env.EXPO_PUBLIC_API_URL`, so it is read here and nowhere else.
export function apiBase(fromEnv: string | undefined = process.env.EXPO_PUBLIC_API_URL): string {
  return (fromEnv || DEFAULT_API).replace(/\/+$/, '')
}
