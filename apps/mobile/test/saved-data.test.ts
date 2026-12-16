import { describe, expect, it } from 'vitest'
import { ApiFailure } from '../src/lib/api/http.ts'
import { createSavedData } from '../src/lib/saved-data.logic.ts'

function setup(demo = false, saved: Record<string, string> = {}) {
  const disk = new Map(Object.entries(saved))
  let reads = 0
  const io = {
    read: async (n: string) => (reads++, disk.get(n) ?? null),
    write: async (n: string, t: string) => void disk.set(n, t),
  }
  return { data: createSavedData(io, () => demo), disk, reads: () => reads }
}
const offline = () => Promise.reject(new ApiFailure(0, 'network'))

describe('saved admin data', () => {
  it('saves what the server sends and returns it', async () => {
    const { data, disk } = setup()
    expect(await data.cached('todas.json', async () => ({ items: [1] }))).toEqual({ items: [1] })
    expect(JSON.parse(disk.get('todas.json')!)).toEqual({ items: [1] })
  })

  it('answers from the saved copy when offline', async () => {
    const { data } = setup(false, { 'todas.json': '{"items":[2]}' })
    expect(await data.cached('todas.json', offline)).toEqual({ items: [2] })
  })

  it('still fails offline when nothing is saved', async () => {
    const { data } = setup()
    await expect(data.cached('todas.json', offline)).rejects.toMatchObject({ code: 'network' })
  })

  it("never saves the demo's data over the real copy", async () => {
    const { data, disk } = setup(true, { 'todas.json': '{"items":["real"]}' })
    expect(await data.cached('todas.json', async () => ({ items: ['demo'] }))).toEqual({ items: ['demo'] })
    expect(disk.get('todas.json')).toBe('{"items":["real"]}')
  })

  it('in the demo, offline is offline (the real copy is not shown)', async () => {
    const { data } = setup(true, { 'todas.json': '{"items":["real"]}' })
    await expect(data.cached('todas.json', offline)).rejects.toMatchObject({ code: 'network' })
  })

  it('passes other server errors through without reading the copy', async () => {
    const { data, reads } = setup(false, { 'todas.json': '{"items":[2]}' })
    await expect(data.cached('todas.json', () => Promise.reject(new ApiFailure(500, 'internal')))).rejects.toMatchObject({ code: 'internal' })
    expect(reads()).toBe(0)
  })

  it('ignores a corrupt saved copy', async () => {
    const { data } = setup(false, { 'todas.json': '{oops' })
    await expect(data.cached('todas.json', offline)).rejects.toMatchObject({ code: 'network' })
  })
})
