import { DEFAULT_FARE_CONFIG } from '@todago/core'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'

useTestDb()

const PACK = join('..', '..', 'packs', 'lucena')
const manifestBytes = readFileSync(join(PACK, 'manifest.json'))

describe('sync check', () => {
  it('sync reports versions and changes after a fare post', async () => {
    const t = makeTestApp()
    const first = await t.http.get('/v1/sync')
    expect(first.status).toBe(200)
    expect(first.body).toEqual({
      townPack: { town: 'lucena', version: (JSON.parse(manifestBytes.toString('utf8')) as { version: number }).version, manifestSha256: createHash('sha256').update(manifestBytes).digest('hex') },
      todaPack: { version: 0 },
      fares: { version: 1 },
    })
    const admin = await seedAccount(t.deps, 'admin')
    await t.http.post('/v1/admin/fares').set(admin.auth).send(DEFAULT_FARE_CONFIG)
    await t.http.post('/v1/admin/todas').set(admin.auth).send({ name: 'X TODA', terminal: [121.6, 13.93] })
    const next = await t.http.get('/v1/sync')
    expect(next.body.fares.version).toBe(2)
    expect(next.body.todaPack.version).toBe(1)
  })

  it('a missing pack folder reports no town pack instead of failing', async () => {
    const t = makeTestApp({ packsDir: 'no-such-folder' })
    expect((await t.http.get('/v1/sync')).body.townPack).toBeNull()
  })
})

describe('town pack hosting', () => {
  it('pack manifest served with no-cache and roads.bin bytes match the file', async () => {
    const t = makeTestApp()
    const manifest = await t.http.get('/packs/lucena/manifest.json')
    expect(manifest.status).toBe(200)
    expect(manifest.headers['cache-control']).toBe('no-cache')
    expect(manifest.body.town).toBe('lucena')
    const roads = await t.http.get('/packs/lucena/roads.bin?fresh=abc').buffer(true).parse((res, done) => {
      const chunks: Buffer[] = []
      res.on('data', (c: Buffer) => chunks.push(c))
      res.on('end', () => done(null, Buffer.concat(chunks)))
    })
    expect(roads.status).toBe(200)
    expect(roads.headers['cache-control']).toBe('public, max-age=86400, immutable')
    expect(Buffer.compare(roads.body as Buffer, readFileSync(join(PACK, 'roads.bin')))).toBe(0)
  })

  it('GET /packs/lucena/../../package.json is 404', async () => {
    const t = makeTestApp()
    expect((await t.http.get('/packs/lucena/../../package.json')).status).toBe(404)
    expect((await t.http.get('/packs/lucena/%2e%2e/%2e%2e/package.json')).status).toBe(404)
  })

  it('a missing pack file is 404', async () => {
    expect((await makeTestApp().http.get('/packs/lucena/nope.bin')).status).toBe(404)
  })
})
