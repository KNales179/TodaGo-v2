import { describe, expect, it } from 'vitest'
import { apiBase, DEFAULT_API } from '../src/lib/env.ts'

describe('apiBase', () => {
  it('uses EXPO_PUBLIC_API_URL without a trailing slash, else the emulator host', () => {
    expect(apiBase('https://todago-api.onrender.com/')).toBe('https://todago-api.onrender.com')
    expect(apiBase(undefined)).toBe(DEFAULT_API)
    expect(apiBase('')).toBe(DEFAULT_API)
  })
})
