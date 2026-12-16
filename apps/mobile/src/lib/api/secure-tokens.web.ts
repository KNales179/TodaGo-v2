// Tokens in the browser: localStorage (the web build is the demo's; there is no keychain to use).
import type { Tokens, TokenStore } from './session.ts'

const KEY = 'todago.tokens'

export const secureTokenStore: TokenStore = {
  async load() {
    try {
      const raw = globalThis.localStorage?.getItem(KEY)
      return raw ? (JSON.parse(raw) as Tokens) : null
    } catch {
      return null
    }
  },
  async save(t) {
    if (t) globalThis.localStorage?.setItem(KEY, JSON.stringify(t))
    else globalThis.localStorage?.removeItem(KEY)
  },
}
