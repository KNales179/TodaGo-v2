import { DEFAULT_FARE_CONFIG, matchToda, type LngLat } from '@todago/core'
import { describe, expect, it } from 'vitest'
import { Account } from '../../src/modules/accounts/account.model.ts'
import { DriverProfile } from '../../src/modules/accounts/profiles.model.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'

useTestDb()

// A line running ~2.2 km east from the terminal; 0.001° of longitude ≈ 108 m here.
const LINE: LngLat[] = Array.from({ length: 21 }, (_, i) => [121.6 + 0.001 * i, 13.93] as LngLat)
const TODA = { name: 'San Roque TODA', terminal: [121.6, 13.93], zoneRadiusM: 0, barangay: 'San Roque' }
const MAIN = { name: 'San Roque – Pacific Mall', path: LINE, stops: [{ name: 'Pacific Mall', point: [121.62, 13.93] }], isMain: true }

async function world() {
  const t = makeTestApp()
  const admin = await seedAccount(t.deps, 'admin')
  const toda = (await t.http.post('/v1/admin/todas').set(admin.auth).send(TODA)).body.toda
  return { t, admin, toda }
}

describe('TODAs and lines', () => {
  it('admin creates a toda and a line; pack version goes up by 2', async () => {
    const t = makeTestApp()
    const admin = await seedAccount(t.deps, 'admin')
    const before = (await t.http.get('/v1/todas/pack')).body.version
    const made = await t.http.post('/v1/admin/todas').set(admin.auth).send(TODA)
    expect(made.status).toBe(201)
    expect(made.body.toda).toMatchObject({ name: 'San Roque TODA', terminal: [121.6, 13.93], zoneRadiusM: 0, active: true })
    const line = await t.http.post(`/v1/admin/todas/${made.body.toda.id}/lines`).set(admin.auth).send(MAIN)
    expect(line.status).toBe(201)
    expect((await t.http.get('/v1/todas/pack')).body.version).toBe(before + 2)
    const one = await t.http.get(`/v1/todas/${made.body.toda.id}`)
    expect(one.body.toda.lines).toHaveLength(1)
    expect(one.body.toda.lines[0]).toMatchObject({ name: MAIN.name, isMain: true, stops: [{ name: 'Pacific Mall', point: [121.62, 13.93] }] })
  })

  it('line with one point is validation_failed', async () => {
    const { t, admin, toda } = await world()
    const res = await t.http.post(`/v1/admin/todas/${toda.id}/lines`).set(admin.auth).send({ ...MAIN, path: [[121.6, 13.93]] })
    expect(res.body.error).toBe('validation_failed')
  })

  it('a terminal off the map is validation_failed', async () => {
    const t = makeTestApp()
    const admin = await seedAccount(t.deps, 'admin')
    expect((await t.http.post('/v1/admin/todas').set(admin.auth).send({ ...TODA, terminal: [999, 13.93] })).body.error).toBe('validation_failed')
  })

  it('a duplicate toda name is a conflict', async () => {
    const { t, admin } = await world()
    expect((await t.http.post('/v1/admin/todas').set(admin.auth).send(TODA)).status).toBe(409)
  })

  it('toda pack has core TodaLine shape and matchToda finds it', async () => {
    const { t, admin, toda } = await world()
    await t.http.post(`/v1/admin/todas/${toda.id}/lines`).set(admin.auth).send({ ...MAIN, isMain: false, name: 'Side' , path: [[121.6, 13.93], [121.6, 13.94]] })
    await t.http.post(`/v1/admin/todas/${toda.id}/lines`).set(admin.auth).send(MAIN)
    const pack = (await t.http.get('/v1/todas/pack')).body
    expect(pack.fares).toEqual(DEFAULT_FARE_CONFIG)
    expect(pack.todas[0]).toEqual({ id: toda.id, active: true, terminal: [121.6, 13.93], radiusMeters: 0, lines: [LINE, [[121.6, 13.93], [121.6, 13.94]]], stops: [[121.62, 13.93]] })
    const match = matchToda([121.6, 13.93], [121.615, 13.93], pack.todas)
    expect(match.todaId).toBe(toda.id)
  })

  it('making a line main demotes the old main line', async () => {
    const { t, admin, toda } = await world()
    const first = (await t.http.post(`/v1/admin/todas/${toda.id}/lines`).set(admin.auth).send(MAIN)).body.line
    await t.http.post(`/v1/admin/todas/${toda.id}/lines`).set(admin.auth).send({ ...MAIN, name: 'New main' })
    const lines = (await t.http.get(`/v1/todas/${toda.id}`)).body.toda.lines
    expect(lines.filter((l: { isMain: boolean }) => l.isMain).map((l: { name: string }) => l.name)).toEqual(['New main'])
    expect(lines.find((l: { id: string }) => l.id === first.id).isMain).toBe(false)
  })

  it('lines can be edited and deleted, each bumping the version', async () => {
    const { t, admin, toda } = await world()
    const line = (await t.http.post(`/v1/admin/todas/${toda.id}/lines`).set(admin.auth).send(MAIN)).body.line
    const v = (await t.http.get('/v1/todas/pack')).body.version
    expect((await t.http.patch(`/v1/admin/lines/${line.id}`).set(admin.auth).send({ name: 'Renamed' })).body.line.name).toBe('Renamed')
    expect((await t.http.delete(`/v1/admin/lines/${line.id}`).set(admin.auth)).status).toBe(200)
    expect((await t.http.get('/v1/todas/pack')).body.version).toBe(v + 2)
    expect((await t.http.get(`/v1/todas/${toda.id}`)).body.toda.lines).toEqual([])
  })

  it('an unknown toda is 404', async () => {
    const t = makeTestApp()
    expect((await t.http.get('/v1/todas/0123456789abcdef01234567')).status).toBe(404)
  })

  it('passenger cannot create todas', async () => {
    const t = makeTestApp()
    const p = await seedAccount(t.deps, 'passenger')
    expect((await t.http.post('/v1/admin/todas').set(p.auth).send(TODA)).status).toBe(403)
  })
})

describe('presidents and invites', () => {
  it('admin appoints a member driver as president; the old president steps down', async () => {
    const { t, admin, toda } = await world()
    const first = await seedAccount(t.deps, 'driver', { todaId: toda.id })
    const second = await seedAccount(t.deps, 'driver', { todaId: toda.id })
    expect((await t.http.post(`/v1/admin/todas/${toda.id}/president`).set(admin.auth).send({ driverAccountId: first.id })).status).toBe(200)
    await t.http.post(`/v1/admin/todas/${toda.id}/president`).set(admin.auth).send({ driverAccountId: second.id })
    expect((await Account.findById(first.id).lean())!.roles).toEqual(['driver'])
    expect((await Account.findById(second.id).lean())!.roles).toEqual(['driver', 'president'])
    expect((await DriverProfile.findOne({ accountId: first.id }).lean())!.isPresident).toBe(false)
  })

  it('appointing a non-member as president gives conflict', async () => {
    const { t, admin, toda } = await world()
    const outsider = await seedAccount(t.deps, 'driver')
    expect((await t.http.post(`/v1/admin/todas/${toda.id}/president`).set(admin.auth).send({ driverAccountId: outsider.id })).body.error).toBe('conflict')
  })

  it('invite accepted sets driver todaId; second accept gives conflict', async () => {
    const { t, toda } = await world()
    const pres = await seedAccount(t.deps, 'president', { todaId: toda.id })
    const d = await seedAccount(t.deps, 'driver')
    const sent: string[] = []
    t.deps.realtime = { emitToAccount: (id, ev) => void sent.push(`${id}:${ev}`), emitToRole() {}, disconnectAccount() {}, disconnectAll() {}, isConnected: () => false, close: async () => {} }
    const inv = await t.http.post(`/v1/todas/${toda.id}/invites`).set(pres.auth).send({ driverAccountId: d.id })
    expect(inv.status).toBe(201)
    expect(sent).toEqual([`${d.id}:toda:invite`])
    const mine = await t.http.get('/v1/me/invites').set(d.auth)
    expect(mine.body.items).toEqual([expect.objectContaining({ id: inv.body.invite.id, todaId: toda.id, todaName: 'San Roque TODA' })])
    expect((await t.http.post(`/v1/me/invites/${inv.body.invite.id}/accept`).set(d.auth)).status).toBe(200)
    expect((await t.http.get('/v1/me').set(d.auth)).body.driver.todaId).toBe(toda.id)
    expect((await t.http.post(`/v1/me/invites/${inv.body.invite.id}/accept`).set(d.auth)).body.error).toBe('conflict')
  })

  it('president of another toda cannot invite (403 forbidden)', async () => {
    const { t, admin, toda } = await world()
    const other = (await t.http.post('/v1/admin/todas').set(admin.auth).send({ ...TODA, name: 'Other TODA' })).body.toda
    const pres = await seedAccount(t.deps, 'president', { todaId: other.id })
    const d = await seedAccount(t.deps, 'driver')
    const res = await t.http.post(`/v1/todas/${toda.id}/invites`).set(pres.auth).send({ driverAccountId: d.id })
    expect(res.status).toBe(403)
    expect(res.body.error).toBe('forbidden')
  })

  it('inviting a driver who already has a toda gives already_member', async () => {
    const { t, admin, toda } = await world()
    const member = await seedAccount(t.deps, 'driver', { todaId: toda.id })
    const res = await t.http.post(`/v1/todas/${toda.id}/invites`).set(admin.auth).send({ driverAccountId: member.id })
    expect(res.status).toBe(409)
    expect(res.body.error).toBe('already_member')
  })

  it('a driver cannot accept an invite meant for someone else', async () => {
    const { t, admin, toda } = await world()
    const d = await seedAccount(t.deps, 'driver')
    const other = await seedAccount(t.deps, 'driver')
    const inv = (await t.http.post(`/v1/todas/${toda.id}/invites`).set(admin.auth).send({ driverAccountId: d.id })).body.invite
    expect((await t.http.post(`/v1/me/invites/${inv.id}/accept`).set(other.auth)).status).toBe(404)
  })

  it('a plain driver cannot invite', async () => {
    const { t, toda } = await world()
    const d = await seedAccount(t.deps, 'driver', { todaId: toda.id })
    const other = await seedAccount(t.deps, 'driver')
    expect((await t.http.post(`/v1/todas/${toda.id}/invites`).set(d.auth).send({ driverAccountId: other.id })).status).toBe(403)
  })
})
