// The colours for the current mode (the setting, or the phone's), and the hooks screens use for text and theme.
import { brand, type ColorToken, type Mode } from '@todago/config'
import { useSyncExternalStore } from 'react'
import { useColorScheme } from 'react-native'
import { getLang, subscribeLang, t } from './i18n/index.ts'
import { getPrefs, subscribePrefs } from './prefs.ts'

export function useMode(): Mode {
  const pref = useSyncExternalStore(subscribePrefs, () => getPrefs().theme)
  const system = useColorScheme()
  return pref === 'system' ? (system === 'dark' ? 'dark' : 'light') : pref
}

export function useColors(): Record<ColorToken, string> {
  return brand.colors[useMode()]
}

/** Re-renders the screen when the language changes; returns t. */
export function useT(): typeof t {
  useSyncExternalStore(subscribeLang, getLang)
  return t
}
