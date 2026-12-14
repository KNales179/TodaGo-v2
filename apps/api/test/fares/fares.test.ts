import { DEFAULT_FARE_CONFIG } from '@todago/core'
import { describe, expect, it } from 'vitest'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'

useTestDb()

const raised = { ...DEFAULT_FARE_CONFIG, regular: { ...DEFAULT_FARE_CONFIG.regular, baseFare: 25 } }

describe('fares', () => {
  it('first read seeds version 1 equal to DEFAULT_FARE_CONFIG', async () => {
    const t = makeTestApp()
    const res = await t.http.get('/v1/fares/current')
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ version: 1, config: DEFAULT_FARE_CONFIG, createdBy: null })
  })

  it('two first reads at once still make one version 1', async () => {
    const t = makeTestApp()
    const [a, b] = await Promise.all([t.http.get('/v1/fares/current'), t.http.get('/v1/fares/current')])
    expect([a.body.version, b.body.version]).toEqual([1, 1])
    const admin = await seedAccount(t.deps, 'admin')
    expect((await t.http.get('/v1/admin/fares').set(admin.auth)).body.items).toHaveLength(1)
  })

  it('admin posts a new version; old one kept', async () => {
    const t = makeTestApp()
    const admin = await seedAccount(t.deps, 'admin')
    const made = await t.http.post('/v1/admin/fares').set(admin.auth).send(raised)
    expect(made.status).toBe(201)
    expect(made.body.fares).toMatchObject({ version: 2, createdBy: admin.id })
    expect((await t.http.get('/v1/fares/current')).body.config.regular.baseFare).toBe(25)
    const all = (await t.http.get('/v1/admin/fares').set(admin.auth)).body.items
    expect(all.map((f: { version: number }) => f.version)).toEqual([2, 1])
    const audit = (await t.http.get('/v1/admin/audit').set(admin.auth)).body.items
    expect(audit[0]).toMatchObject({ action: 'fares.created', targetType: 'fares', targetId: '2' })
  })

  it('discount percent 120 is validation_failed', async () => {
    const t = makeTestApp()
    const admin = await seedAccount(t.deps, 'admin')
    const res = await t.http.post('/v1/admin/fares').set(admin.auth).send({ ...DEFAULT_FARE_CONFIG, discounts: { ...DEFAULT_FARE_CONFIG.discounts, percent: 120 } })
    expect(res.body.error).toBe('validation_failed')
  })

  it('negative baseFare is validation_failed', async () => {
    const t = makeTestApp()
    const admin = await seedAccount(t.deps, 'admin')
    const res = await t.http.post('/v1/admin/fares').set(admin.auth).send({ ...DEFAULT_FARE_CONFIG, regular: { ...DEFAULT_FARE_CONFIG.regular, baseFare: -5 } })
    expect(res.body.error).toBe('validation_failed')
  })

  it('zero baseKm is validation_failed', async () => {
    const t = makeTestApp()
    const admin = await seedAccount(t.deps, 'admin')
    const res = await t.http.post('/v1/admin/fares').set(admin.auth).send({ ...DEFAULT_FARE_CONFIG, special: { ...DEFAULT_FARE_CONFIG.special, baseKm: 0 } })
    expect(res.body.error).toBe('validation_failed')
  })

  it('a driver cannot post fares', async () => {
    const t = makeTestApp()
    const d = await seedAccount(t.deps, 'driver')
    expect((await t.http.post('/v1/admin/fares').set(d.auth).send(raised)).status).toBe(403)
  })
})
