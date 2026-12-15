// Light, dark or the system's choice (spec §15), kept in localStorage. Colours are the brand's CSS variables.
import { cssVars, type Mode } from '@todago/config'

export type ThemePref = 'system' | 'light' | 'dark'
export const THEME_KEY = 'todago.admin.theme'

export const resolveMode = (pref: ThemePref, systemDark: boolean): Mode => (pref === 'system' ? (systemDark ? 'dark' : 'light') : pref)

export function loadThemePref(storage: Storage = localStorage): ThemePref {
  const v = storage.getItem(THEME_KEY)
  return v === 'light' || v === 'dark' ? v : 'system'
}

/** Saves the choice and marks <html> so the CSS picks the right variables. */
export function applyThemePref(pref: ThemePref, doc: Document = document, storage: Storage = localStorage): void {
  if (pref === 'system') {
    storage.removeItem(THEME_KEY)
    delete doc.documentElement.dataset.theme
  } else {
    storage.setItem(THEME_KEY, pref)
    doc.documentElement.dataset.theme = pref
  }
}

/** Writes both modes' variables: light by default, dark when chosen or when the system is dark and nothing is chosen. */
export function installTheme(doc: Document = document): void {
  const block = (vars: Record<string, string>) => Object.entries(vars).map(([k, v]) => `${k}: ${v};`).join(' ')
  const style = doc.createElement('style')
  style.textContent = [
    `:root { color-scheme: light; ${block(cssVars('light'))} }`,
    `:root[data-theme="dark"] { color-scheme: dark; ${block(cssVars('dark'))} }`,
    `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { color-scheme: dark; ${block(cssVars('dark'))} } }`,
  ].join('\n')
  doc.head.appendChild(style)
  applyThemePref(loadThemePref(), doc)
}

export const systemDark = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
