// Tokens in the phone's keychain/keystore (expo-secure-store). Only this file touches it.
import * as SecureStore from 'expo-secure-store'
import type { Tokens, TokenStore } from './session.ts'

const KEY = 'todago.tokens'

export const secureTokenStore: TokenStore = {
  async load() {
    try {
      const raw = await SecureStore.getItemAsync(KEY)
      return raw ? (JSON.parse(raw) as Tokens) : null
    } catch {
      return null
    }
  },
  async save(t) {
    if (t) await SecureStore.setItemAsync(KEY, JSON.stringify(t))
    else await SecureStore.deleteItemAsync(KEY)
  },
}
