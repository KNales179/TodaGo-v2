import { beforeEach, describe, expect, it, vi } from 'vitest'

const disk = new Map<string, string>()
vi.mock('../src/lib/storage/text-store.ts', () => ({
  readText: async (name: string) => disk.get(name) ?? null,
  writeText: async (name: string, text: string) => void disk.set(name, text),
}))

const { getPrefs, loadPrefs, setPrefs } = await import('../src/lib/prefs.ts')

describe('prefs', () => {
  beforeEach(() => disk.clear())

  it('starts flat, with no tilt saved', async () => {
    expect((await loadPrefs()).mapTilt).toBe(false)
  })

  it('remembers the 3D tilt', async () => {
    await setPrefs({ mapTilt: true })
    expect(JSON.parse(disk.get('prefs.json')!).mapTilt).toBe(true)
    expect((await loadPrefs()).mapTilt).toBe(true)
    expect(getPrefs().mapTilt).toBe(true)
  })

  it('falls back to defaults when the saved file is corrupt', async () => {
    disk.set('prefs.json', '{not json')
    const p = await loadPrefs()
    expect(p).toEqual(expect.objectContaining({ theme: 'system', mapTilt: false, toursSeen: [] }))
  })
})
