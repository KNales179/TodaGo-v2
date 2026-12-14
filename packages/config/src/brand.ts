// The locked TODA-GO brand (docs/spec/rules.md §7). Hex values live in tokens.json so the Tailwind preset can read them too.
import tokens from './tokens.json' with { type: 'json' }

export type Mode = 'light' | 'dark'
export const TOKENS = ['bg', 'surface', 'ink', 'muted', 'line', 'primary', 'onPrimary', 'accent', 'accentText', 'error', 'gold'] as const
export type ColorToken = (typeof TOKENS)[number]

export const brand = {
  colors: tokens as Record<Mode, Record<ColorToken, string>>,
  fonts: { display: 'Montserrat', body: 'Inter' },
  scale: { heading: 28, section: 20, body: 16, caption: 13 },
} as const

const channels = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`
}

/** CSS custom properties for one mode, as "r g b" channels so Tailwind's alpha modifiers work. */
export function cssVars(mode: Mode): Record<string, string> {
  const out: Record<string, string> = {}
  for (const t of TOKENS) out[`--color-${t}`] = channels(brand.colors[mode][t])
  return out
}
