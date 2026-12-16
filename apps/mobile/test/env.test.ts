import { describe, expect, it } from 'vitest'
import { apiBase, devHost, packBase } from '../src/lib/env.ts'

describe('devHost', () => {
  it("takes Expo's host address, else the browser's, else localhost", () => {
    expect(devHost('192.168.1.5:8081', null)).toBe('192.168.1.5')
    expect(devHost(null, 'localhost')).toBe('localhost')
    expect(devHost(undefined, undefined)).toBe('localhost')
  })
})

describe('apiBase', () => {
  it('uses EXPO_PUBLIC_API_URL without a trailing slash, else port 4000 on the dev host', () => {
    expect(apiBase('https://api.example/', 'x')).toBe('https://api.example')
    expect(apiBase(undefined, '192.168.1.5')).toBe('http://192.168.1.5:4000')
    expect(apiBase('', '192.168.1.5')).toBe('http://192.168.1.5:4000')
  })
})

describe('packBase', () => {
  it("points at the lucena folder of EXPO_PUBLIC_PACK_URL, else the pack server's port 4100", () => {
    expect(packBase('https://static.example/packs/', 'x')).toBe('https://static.example/packs/lucena')
    expect(packBase('', '192.168.1.5')).toBe('http://192.168.1.5:4100/lucena')
    expect(packBase(undefined, 'localhost')).toBe('http://localhost:4100/lucena')
  })
})
