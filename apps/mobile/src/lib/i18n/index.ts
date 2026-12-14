// t(): the one way text reaches the screen. The language is a small store screens subscribe to.
import { en, type MsgKey } from './en.ts'
import { fil } from './fil.ts'

export type Lang = 'en' | 'fil'
export type { MsgKey }

const DICTS: Record<Lang, Record<MsgKey, string>> = { en, fil }
let lang: Lang = 'en'
const listeners = new Set<() => void>()

export const getLang = (): Lang => lang
export function setLang(l: Lang): void {
  if (l === lang) return
  lang = l
  for (const fn of listeners) fn()
}
export function subscribeLang(fn: () => void): () => void {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}

export function hasKey(key: string): key is MsgKey {
  return key in en
}

export function t(key: MsgKey, vars?: Record<string, string | number>): string {
  const s = DICTS[lang][key]
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s
}

/** Filipino for fil-* and tl-* locales (Tagalog), English otherwise. */
export function langFromLocale(tag: string | null): Lang {
  const base = (tag ?? '').toLowerCase().split(/[-_]/)[0]
  return base === 'fil' || base === 'tl' ? 'fil' : 'en'
}
