// Stage 5 API additions (spec §15): dashboard stats, live map feed, account search, admin list and removal,
// audit filters, and CORS for the admin site.
import mongoose from 'mongoose'
import { describe, expect, it } from 'vitest'
import { audit } from '../../src/lib/audit.ts'
import { Account } from '../../src/modules/accounts/account.model.ts'
import { PassengerProfile } from '../../src/modules/accounts/profiles.model.ts'
import { RefreshToken } from '../../src/modules/auth/token.models.ts'
import { Booking } from '../../src/modules/bookings/booking.model.ts'
import { DriverStateModel } from '../../src/modules/drivers/driver-state.model.ts'
import { Appeal } from '../../src/modules/moderation/appeal.model.ts'
import { Report } from '../../src/modules/moderation/report.model.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'

useTestDb()

const NOW = new Date('2026-12-14T08:00:00Z') // 16:00 in Lucena
const P: [number, number] = [121.6172, 13.9318]

async function ride(status: string, requestedAt: Date, extra: Record<string, unknown> = {}) {
  return Booking.create({
    kind: 'CLASSIC',
    status,
    passengerId: new mongoose.Types.ObjectId(),
    partySize: 1,
    pickup: { point: P, label: 'Pickup' },
    dropoff: { point: [P[0] + 0.01, P[1]], label: 'Drop-off' },
    faresVersion: 1,
    payment: { method: 'cash' },
    requestedAt,
    ...extra,
  })
}

describe('GET /v1/admin/stats', () => {
  it('counts the queues, today in Lucena, and now', async () => {
    const t = makeTestApp()
    const admin = await seedAccount(t.deps, 'admin')
    await seedAccount(t.deps, 'driver') // pending verification by default
    const pass = await seedAccount(t.deps, 'passenger')
    await PassengerProfile.updateOne({ accountId: pass.id }, { 'discount.status': 'pending', 'discount.kind': 'student' })
    const base = { bookingId: new mongoose.Types.ObjectId(), reporterKind: 'passenger' as const, kind: 'rude', at: NOW }
    await Report.create({ ...base, reporterId: new mongoose.Types.ObjectId(), status: 'open' })
    await Report.create({ ...base, reporterId: new mongoose.Types.ObjectId(), status: 'in_progress' })
    await Report.create({ ...base, reporterId: new mongoose.Types.ObjectId(), status: 'resolved' })
    await Appeal.create({ accountId: new mongoose.Types.ObjectId(), role: 'passenger', type: 'ban', text: 'Please let me back in', at: NOW })
    // Lucena's day started at 2026-12-13T16:00Z.
    await ride('completed', new Date('2026-12-13T16:30:00Z'), { fare: { total: 30 } })
    await ride('cancelled', new Date('2026-12-14T07:00:00Z'))
    await ride('assigned', new Date('2026-12-14T07:50:00Z'))
    await ride('completed', new Date('2026-12-13T15:30:00Z'), { fare: { total: 99 } }) // yesterday in Lucena
    await DriverStateModel.create({ driverId: new mongoose.Types.ObjectId(), online: true, capacityTotal: 4, lastSeenAt: NOW })

    const res = await t.http.get('/v1/admin/stats').set(admin.auth)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      needsAction: { driverReviews: 1, discountReviews: 1, openReports: 2, pendingAppeals: 1 },
      today: { rides: 3, completed: 1, cancelled: 1, fareTotal: 30 },
      now: { driversOnline: 1, activeRides: 1 },
    })
  })
})

describe('GET /v1/admin/live', () => {
  it('lists drivers seen in the last 2 minutes with a position, and active rides', async () => {
    const t = makeTestApp()
    const admin = await seedAccount(t.deps, 'admin')
    const fresh = await seedAccount(t.deps, 'driver')
    const stale = await seedAccount(t.deps, 'driver')
    const off = await seedAccount(t.deps, 'driver')
    const loc = { type: 'Point' as const, coordinates: P }
    await DriverStateModel.create({ driverId: fresh.id, online: true, capacityTotal: 4, capacityUsed: 2, location: loc, lastSeenAt: new Date(NOW.getTime() - 60_000) })
    await DriverStateModel.create({ driverId: stale.id, online: true, capacityTotal: 4, location: loc, lastSeenAt: new Date(NOW.getTime() - 180_000) })
    await DriverStateModel.create({ driverId: off.id, online: false, capacityTotal: 4, location: loc, lastSeenAt: NOW })
    const active = await ride('assigned', NOW, { driverId: fresh.id })
    await ride('completed', NOW)

    const res = await t.http.get('/v1/admin/live').set(admin.auth)
    expect(res.status).toBe(200)
    expect(res.body.drivers).toHaveLength(1)
    expect(res.body.drivers[0]).toMatchObject({ accountId: fresh.id, plate: expect.any(String), trikeColor: 'yellow', point: P, capacityUsed: 2, capacityTotal: 4 })
    expect(res.body.rides).toEqual([
      { id: String(active._id), status: 'assigned', pickup: { point: P, label: 'Pickup' }, dropoff: { point: [P[0] + 0.01, P[1]], label: 'Drop-off' }, driverAccountId: fresh.id },
    ])
  })
})

describe('GET /v1/admin/accounts', () => {
  it('finds by email prefix, name part and phone', async () => {
    const t = makeTestApp()
    const admin = await seedAccount(t.deps, 'admin')
    const p = await seedAccount(t.deps, 'passenger')
    await PassengerProfile.updateOne({ accountId: p.id }, { name: 'Maria Clara Santos', phone: '+639175551234' })
    const byEmail = await t.http.get(`/v1/admin/accounts?q=${encodeURIComponent(p.email.slice(0, 6).toUpperCase())}`).set(admin.auth)
    expect(byEmail.body.items.map((r: { id: string }) => r.id)).toContain(p.id)
    const byName = await t.http.get('/v1/admin/accounts?q=clara').set(admin.auth)
    expect(byName.body.items.map((r: { id: string }) => r.id)).toEqual([p.id])
    expect(byName.body.items[0]).toMatchObject({ email: p.email, roles: ['passenger'], status: 'active', name: 'Maria Clara Santos', phone: '+639175551234' })
    const byPhone = await t.http.get('/v1/admin/accounts?q=5551234').set(admin.auth)
    expect(byPhone.body.items.map((r: { id: string }) => r.id)).toEqual([p.id])
  })

  it('treats regex characters literally and refuses an over-long query', async () => {
    const t = makeTestApp()
    const admin = await seedAccount(t.deps, 'admin')
    await seedAccount(t.deps, 'passenger')
    const odd = await t.http.get(`/v1/admin/accounts?q=${encodeURIComponent('a.b*(')}`).set(admin.auth)
    expect(odd.status).toBe(200)
    expect(odd.body.items).toEqual([])
    const dot = await t.http.get('/v1/admin/accounts?q=.').set(admin.auth)
    expect(dot.body.items).toEqual([])
    const long = await t.http.get(`/v1/admin/accounts?q=${'x'.repeat(81)}`).set(admin.auth)
    expect(long.status).toBe(400)
    expect(long.body.error).toBe('validation_failed')
  })

  it('filters by role and status and pages with before', async () => {
    const t = makeTestApp()
    const admin = await seedAccount(t.deps, 'admin')
    const d = await seedAccount(t.deps, 'driver')
    await Account.updateOne({ _id: d.id }, { status: 'banned', statusReason: 'Fraud' })
    for (let i = 0; i < 52; i++) await seedAccount(t.deps, 'passenger')
    const drivers = await t.http.get('/v1/admin/accounts?role=driver&status=banned').set(admin.auth)
    expect(drivers.body.items.map((r: { id: string }) => r.id)).toEqual([d.id])
    expect(drivers.body.items[0].statusReason).toBe('Fraud')
    const page1 = await t.http.get('/v1/admin/accounts?role=passenger').set(admin.auth)
    expect(page1.body.items).toHaveLength(50)
    expect(page1.body.nextBefore).toBe(page1.body.items[49].id)
    const page2 = await t.http.get(`/v1/admin/accounts?role=passenger&before=${page1.body.nextBefore}`).set(admin.auth)
    expect(page2.body.items).toHaveLength(2)
    expect(page2.body.nextBefore).toBeNull()
  })
})

describe('GET /v1/admin/accounts?todaId', () => {
  it("lists a TODA's member drivers", async () => {
    const t = makeTestApp()
    const admin = await seedAccount(t.deps, 'admin')
    const todaId = String(new mongoose.Types.ObjectId())
    const member = await seedAccount(t.deps, 'driver', { todaId })
    await seedAccount(t.deps, 'driver')
    const res = await t.http.get(`/v1/admin/accounts?todaId=${todaId}`).set(admin.auth)
    expect(res.status).toBe(200)
    expect(res.body.items.map((r: { id: string }) => r.id)).toEqual([member.id])
    expect((await t.http.get('/v1/admin/accounts?todaId=nope').set(admin.auth)).status).toBe(400)
  })
})

describe('admins: list and removal (super admin only)', () => {
  it('lists every admin and super admin', async () => {
    const t = makeTestApp()
    const sa = await seedAccount(t.deps, 'superAdmin')
    const a = await seedAccount(t.deps, 'admin')
    await seedAccount(t.deps, 'passenger')
    const res = await t.http.get('/v1/admin/admins').set(sa.auth)
    expect(res.status).toBe(200)
    expect(res.body.items.map((r: { id: string }) => r.id).sort()).toEqual([sa.id, a.id].sort())
    expect(res.body.items.find((r: { id: string }) => r.id === a.id)).toMatchObject({ email: a.email, roles: ['admin'], status: 'active', name: expect.any(String) })
  })

  it('refuses removing yourself or a non-admin', async () => {
    const t = makeTestApp()
    const sa = await seedAccount(t.deps, 'superAdmin')
    const p = await seedAccount(t.deps, 'passenger')
    const self = await t.http.delete(`/v1/admin/admins/${sa.id}`).set(sa.auth)
    expect(self.status).toBe(409)
    expect(self.body.error).toBe('cannot_remove_self')
    const notAdmin = await t.http.delete(`/v1/admin/admins/${p.id}`).set(sa.auth)
    expect(notAdmin.status).toBe(404)
  })

  it('bans the admin, signs them out everywhere, and audits it', async () => {
    const t = makeTestApp()
    const sa = await seedAccount(t.deps, 'superAdmin')
    const a = await seedAccount(t.deps, 'admin')
    await RefreshToken.create({ accountId: a.id, hash: 'h1', familyId: 'f1', expiresAt: new Date(NOW.getTime() + 86_400_000) })
    const res = await t.http.delete(`/v1/admin/admins/${a.id}`).set(sa.auth)
    expect(res.status).toBe(200)
    const after = await Account.findById(a.id).lean()
    expect(after!.status).toBe('banned')
    expect(after!.statusReason).toBe('Removed by a super admin')
    expect(await RefreshToken.countDocuments({ accountId: a.id, revokedAt: null })).toBe(0)
    const log = await t.http.get('/v1/admin/audit').set(sa.auth)
    expect(log.body.items[0]).toMatchObject({ action: 'admin.removed', targetId: a.id, actorId: sa.id })
    expect((await t.http.get('/v1/admin/stats').set(a.auth)).body.error).toBe('account_banned')
  })

  it('removes another super admin while one remains', async () => {
    const t = makeTestApp()
    const a = await seedAccount(t.deps, 'superAdmin')
    const b = await seedAccount(t.deps, 'superAdmin')
    expect((await t.http.delete(`/v1/admin/admins/${b.id}`).set(a.auth)).status).toBe(200)
    expect((await Account.findById(b.id).lean())!.status).toBe('banned')
  })

  it('two super admins removing each other at once leave at least one active', async () => {
    const t = makeTestApp()
    const a = await seedAccount(t.deps, 'superAdmin')
    const b = await seedAccount(t.deps, 'superAdmin')
    const [ra, rb] = await Promise.all([t.http.delete(`/v1/admin/admins/${b.id}`).set(a.auth), t.http.delete(`/v1/admin/admins/${a.id}`).set(b.auth)])
    expect([ra.status, rb.status].filter((s) => s === 200).length).toBeLessThanOrEqual(1)
    for (const r of [ra, rb]) if (r.status !== 200) expect(['last_super_admin', 'account_banned']).toContain(r.body.error)
    expect(await Account.countDocuments({ roles: 'superAdmin', status: 'active' })).toBeGreaterThanOrEqual(1)
  })
})

describe('GET /v1/admin/audit filters', () => {
  it('pages with before, filters by action prefix and actor, and names the actor', async () => {
    const t = makeTestApp()
    const a = await seedAccount(t.deps, 'admin')
    const b = await seedAccount(t.deps, 'admin')
    for (let i = 0; i < 3; i++) await audit(new Date(NOW.getTime() + i * 1000), a.id, 'driver.approved', 'account', `t${i}`)
    await audit(new Date(NOW.getTime() + 5000), b.id, 'discount.rejected', 'account', 'x')
    await audit(new Date(NOW.getTime() + 6000), b.id, 'driverXapproved', 'account', 'y')

    const first = await t.http.get('/v1/admin/audit?limit=2').set(a.auth)
    expect(first.body.items.map((r: { targetId: string }) => r.targetId)).toEqual(['y', 'x'])
    expect(first.body.items[0].actor).toEqual({ email: b.email, name: expect.any(String) })
    const older = await t.http.get(`/v1/admin/audit?limit=2&before=${first.body.items[1].id}`).set(a.auth)
    expect(older.body.items.map((r: { targetId: string }) => r.targetId)).toEqual(['t2', 't1'])
    const byAction = await t.http.get('/v1/admin/audit?action=driver.').set(a.auth)
    expect(byAction.body.items.map((r: { targetId: string }) => r.targetId)).toEqual(['t2', 't1', 't0'])
    const byActor = await t.http.get(`/v1/admin/audit?actorId=${b.id}`).set(a.auth)
    expect(byActor.body.items.map((r: { targetId: string }) => r.targetId)).toEqual(['y', 'x'])
  })
})

describe('CORS for the admin site', () => {
  it('allows PUT and Range, and exposes the range headers', async () => {
    const t = makeTestApp({ corsOrigins: ['http://localhost:5173'] })
    const pre = await t.http.options('/v1/admin/schedule').set('Origin', 'http://localhost:5173').set('Access-Control-Request-Method', 'PUT')
    expect(pre.status).toBe(204)
    expect(pre.headers['access-control-allow-methods']).toContain('PUT')
    expect(pre.headers['access-control-allow-headers']).toContain('Range')
    const get = await t.http.get('/health').set('Origin', 'http://localhost:5173')
    expect(get.headers['access-control-expose-headers']).toContain('Content-Range')
  })
})

