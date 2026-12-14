export type Lang = 'en' | 'fil'

/** Fills `{name}` placeholders. */
export function format(s: string, vars: Record<string, string | number> = {}): string {
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))
}

/** The phone's language decides the first choice: Filipino for fil/tl, English for anything else. */
export function detectLang(languages: readonly string[]): Lang {
  const first = (languages[0] ?? '').toLowerCase()
  return first.startsWith('fil') || first.startsWith('tl') ? 'fil' : 'en'
}

export const locale = (lang: Lang) => (lang === 'fil' ? 'fil-PH' : 'en-PH')

export function formatDate(iso: string, lang: Lang): string {
  return new Date(iso).toLocaleDateString(locale(lang), { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Day and Lucena time, e.g. for the app's version line. */
export function formatDateTime(iso: string, lang: Lang): string {
  return new Date(iso).toLocaleString(locale(lang), { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' })
}

export function formatPeso(amount: number): string {
  return `₱${amount.toFixed(2)}`
}

export function formatBytes(bytes: number): string {
  return bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`
}

/** How far away a place is, for search results: "350 m", "1.2 km", "12 km". The same in both languages. */
export function formatAway(m: number): string {
  if (m < 995) return `${Math.max(10, Math.round(m / 10) * 10)} m`
  const km = m / 1000
  return km < 9.95 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`
}
