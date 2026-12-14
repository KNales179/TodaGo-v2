import { mkdtempSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { fetchOverpass, OVERPASS_MIRRORS } from '../overpass.ts'

const tmp = () => mkdtempSync(join(tmpdir(), 'sakto-overpass-'))
const good = { version: 0.6, elements: [{ type: 'node', id: 1 }] }

describe('fetchOverpass', () => {
  test('retries across mirrors with doubling backoff until a valid response', async () => {
    const urls: string[] = []
    const replies = [
      new Response('busy', { status: 502 }),
      new Response('<html>runtime error</html>', { status: 200 }),
      new Response(JSON.stringify(good), { status: 200 }),
    ]
    const fetchImpl = (async (url: string) => {
      urls.push(url)
      return replies.shift()!
    }) as unknown as typeof fetch
    const sleeps: number[] = []
    const cacheFile = join(tmp(), 'sub', 'q.json')

    const result = await fetchOverpass('[out:json];node(1);out;', {
      cacheFile,
      fetchImpl,
      baseDelayMs: 1,
      sleep: async (ms) => void sleeps.push(ms),
    })

    expect(result).toEqual(good)
    expect(urls).toEqual([OVERPASS_MIRRORS[0], OVERPASS_MIRRORS[1], OVERPASS_MIRRORS[2]])
    expect(sleeps).toEqual([1, 2])
    expect(existsSync(cacheFile)).toBe(true)
    expect(JSON.parse(readFileSync(cacheFile, 'utf8'))).toEqual(good)
  })

  test('returns the cache without calling fetch', async () => {
    const cacheFile = join(tmp(), 'q.json')
    writeFileSync(cacheFile, JSON.stringify(good))
    const fetchImpl = (async () => {
      throw new Error('fetch must not be called')
    }) as unknown as typeof fetch
    await expect(fetchOverpass('x', { cacheFile, fetchImpl })).resolves.toEqual(good)
  })

  test('throws naming the last status after maxAttempts failures', async () => {
    const fetchImpl = (async () => new Response('busy', { status: 504 })) as unknown as typeof fetch
    await expect(
      fetchOverpass('x', { cacheFile: join(tmp(), 'q.json'), fetchImpl, maxAttempts: 3, baseDelayMs: 1, sleep: async () => {} }),
    ).rejects.toThrow(/504/)
  })
})
