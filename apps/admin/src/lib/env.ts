/** The API's base URL: VITE_API_URL (read as a literal so Vite inlines it), else the local API. No trailing slash. */
export function apiBase(fromEnv: string | undefined = import.meta.env.VITE_API_URL as string | undefined): string {
  const v = (fromEnv ?? '').trim()
  return (v || 'http://localhost:4000').replace(/\/+$/, '')
}
