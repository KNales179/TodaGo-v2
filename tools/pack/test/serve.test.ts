import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startPackServer } from '../serve.ts'

const ROOT = resolve(import.meta.dirname, '..', '..', '..', 'packs')
let server: Awaited<ReturnType<typeof startPackServer>>
const get = (path: string) => fetch(`http://127.0.0.1:${server.port}${path}`)

beforeAll(async () => {
  server = await startPackServer(ROOT, 0)
})
afterAll(() => server.close())

describe('pack server', () => {
  it('serves a pack file with CORS open to any page', async () => {
    const res = await get('/lucena/manifest.json')
    expect(res.status).toBe(200)
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
    expect(res.headers.get('content-type')).toContain('application/json')
    expect(((await res.json()) as { town: string }).town).toBe('lucena')
  })

  it('serves binary files as octet-stream', async () => {
    const res = await get('/lucena/map.pmtiles')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/octet-stream')
  })

  it('refuses paths outside the packs folder and missing files', async () => {
    expect((await get('/lucena/../../package.json')).status).toBe(404)
    expect((await get('/%2e%2e/package.json')).status).toBe(404)
    expect((await get('/..%2fpackage.json')).status).toBe(404)
    expect((await get('/lucena/nope.json')).status).toBe(404)
  })
})
