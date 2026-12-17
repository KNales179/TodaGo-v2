import { describe, expect, it } from 'vitest'
import { apiBase, devHost, HOSTED, packBase, releaseUrl } from '../src/lib/env.ts'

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
  it("points at the lucena folder of EXPO_PUBLIC_PACK_URL, else the packs pushed to the GitHub repo", () => {
    expect(packBase('https://static.example/packs/')).toBe('https://static.example/packs/lucena')
    expect(packBase('http://192.168.1.5:4100')).toBe('http://192.168.1.5:4100/lucena')
    expect(packBase(undefined)).toBe('https://raw.githubusercontent.com/KNales179/TodaGo-v2/main/packs/lucena')
    expect(packBase('')).toBe(`${HOSTED}/packs/lucena`)
  })
})

describe('releaseUrl', () => {
  it('reads the latest-APK note from EXPO_PUBLIC_RELEASE_URL, else from the GitHub repo', () => {
    expect(releaseUrl('https://static.example/android.json')).toBe('https://static.example/android.json')
    expect(releaseUrl(undefined)).toBe(`${HOSTED}/release/android.json`)
  })
})
