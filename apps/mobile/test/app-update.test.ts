import { describe, expect, it } from 'vitest'
import { apkUpdate, codeUpdate, isNewer, readRelease, type CodeUpdates } from '../src/lib/updates/app-update.logic.ts'

describe('isNewer', () => {
  it('compares versions part by part as numbers', () => {
    expect(isNewer('1.0.0', '1.0.1')).toBe(true)
    expect(isNewer('1.9.0', '1.10.0')).toBe(true)
    expect(isNewer('1.0', '1.0.1')).toBe(true)
    expect(isNewer('1.2.0', '1.2.0')).toBe(false)
    expect(isNewer('2.0.0', '1.9.9')).toBe(false)
  })
  it('never prompts when the installed version is unknown (Expo Go, the browser)', () => {
    expect(isNewer(null, '9.0.0')).toBe(false)
    expect(isNewer(undefined, '9.0.0')).toBe(false)
  })
})

describe('readRelease', () => {
  it('needs a version and an https link to the APK', () => {
    expect(readRelease({ version: '1.1.0', apk: 'https://expo.dev/artifacts/eas/a.apk' })).toEqual({ version: '1.1.0', apk: 'https://expo.dev/artifacts/eas/a.apk' })
    expect(readRelease({ version: '1.1.0', apk: '' })).toBeNull()
    expect(readRelease({ version: '1.1.0', apk: 'http://plain/a.apk' })).toBeNull()
    expect(readRelease({ apk: 'https://x/a.apk' })).toBeNull()
    expect(readRelease('nope')).toBeNull()
  })
})

const answer = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch

describe('apkUpdate', () => {
  const note = { version: '1.1.0', apk: 'https://expo.dev/artifacts/eas/a.apk' }
  it('returns the newer APK named by the note', async () => {
    expect(await apkUpdate('1.0.0', 'https://r/android.json', answer(note))).toEqual(note)
  })
  it('stays quiet when the installed APK is current, the note is missing or the phone is offline', async () => {
    expect(await apkUpdate('1.1.0', 'https://r/android.json', answer(note))).toBeNull()
    expect(await apkUpdate('1.0.0', 'https://r/android.json', answer('404: Not Found', 404))).toBeNull()
    const offline = (async () => {
      throw new TypeError('Network request failed')
    }) as typeof fetch
    expect(await apkUpdate('1.0.0', 'https://r/android.json', offline)).toBeNull()
  })
})

function updates(over: Partial<CodeUpdates> & { available?: boolean; isNew?: boolean } = {}) {
  const calls: string[] = []
  const u: CodeUpdates = {
    isEnabled: true,
    checkForUpdateAsync: async () => (calls.push('check'), { isAvailable: over.available ?? true }),
    fetchUpdateAsync: async () => (calls.push('fetch'), { isNew: over.isNew ?? true }),
    ...over,
  }
  return { u, calls }
}

describe('codeUpdate', () => {
  it('downloads a newer published update and says it is ready', async () => {
    const { u, calls } = updates()
    expect(await codeUpdate(u)).toBe(true)
    expect(calls).toEqual(['check', 'fetch'])
  })
  it('does nothing when there is none, in Expo Go (updates off), or offline', async () => {
    const none = updates({ available: false })
    expect(await codeUpdate(none.u)).toBe(false)
    expect(none.calls).toEqual(['check'])
    const off = updates({ isEnabled: false })
    expect(await codeUpdate(off.u)).toBe(false)
    expect(off.calls).toEqual([])
    const offline = updates({
      checkForUpdateAsync: async () => {
        throw new Error('network')
      },
    })
    expect(await codeUpdate(offline.u)).toBe(false)
  })
})
