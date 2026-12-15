// Every admin action shows in the audit log (spec §15, stage 5's "done when"). The admin mutations are read from
// the route registry, so a new admin route without a fixture here fails, and a fixture whose call leaves no audit
// row fails too.
import { DEFAULT_FARE_CONFIG } from '@todago/core'
import mongoose from 'mongoose'
import { describe, expect, it } from 'vitest'
import { AuditLog } from '../../src/lib/audit.ts'
import type { Rule } from '../../src/lib/rules.ts'
import { Account } from '../../src/modules/accounts/account.model.ts'
import { PassengerProfile } from '../../src/modules/accounts/profiles.model.ts'
import { Booking } from '../../src/modules/bookings/booking.model.ts'
import { Appeal } from '../../src/modules/moderation/appeal.model.ts'
import { Report } from '../../src/modules/moderation/report.model.ts'
import { TodaLineModel } from '../../src/modules/todas/toda.model.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'
import { CENTRE, east } from '../helpers/places.ts'
import { seedToda } from '../helpers/rides.ts'

useTestDb()

type T = ReturnType<typeof makeTestApp>
type Who = Awaited<ReturnType<typeof seedAccount>>

/** Non-GET routes an admin calls on someone else's records: the rule names an admin role and no booking role. */
export function adminMutations(list: { method: string; path: string; rule: Rule; static?: true }[]): string[] {
  return list
    .filter((r) => !r.static && r.method !== 'get' && r.rule !== 'public')
    .filter((r) => {
      const rule = r.rule as string[]
      return (rule.includes('admin') || rule.includes('superAdmin')) && !rule.includes('passenger') && !rule.includes('driver')
    })
    .map((r) => `${r.method.toUpperCase()} ${r.path}`)
}

const P = CENTRE
const LINE = [P, east(P, 400)]
const WEEK = { days: { monday: [], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [], sunday: [{ start: '00:00', end: '24:00', allowed: 'both' }] } }

/** Each fixture makes its admin call succeed, as the given admin, and returns the response. */
const FIXTURES: Record<string, (t: T, me: Who) => Promise<{ status: number; body: unknown }>> = {
  'POST /v1/admin/admins': (t, me) => t.http.post('/v1/admin/admins').set(me.auth).send({ email: 'new.admin@todago.test', password: 'long-enough-1', name: 'New Admin' }),
  'DELETE /v1/admin/admins/:id': async (t, me) => t.http.delete(`/v1/admin/admins/${(await seedAccount(t.deps, 'admin')).id}`).set(me.auth),
  'POST /v1/admin/drivers/:accountId/verification': async (t, me) =>
    t.http.post(`/v1/admin/drivers/${(await seedAccount(t.deps, 'driver')).id}/verification`).set(me.auth).send({ decision: 'approved' }),
  'POST /v1/admin/discounts/:accountId': async (t, me) => {
    const p = await seedAccount(t.deps, 'passenger')
    await PassengerProfile.updateOne({ accountId: p.id }, { 'discount.status': 'pending', 'discount.kind': 'student' })
    return t.http.post(`/v1/admin/discounts/${p.id}`).set(me.auth).send({ decision: 'rejected', note: 'Blurry photo' })
  },
  'POST /v1/admin/accounts/:accountId/status': async (t, me) =>
    t.http.post(`/v1/admin/accounts/${(await seedAccount(t.deps, 'passenger')).id}/status`).set(me.auth).send({ status: 'banned', reason: 'Fake bookings' }),
  'POST /v1/admin/todas': (t, me) => t.http.post('/v1/admin/todas').set(me.auth).send({ name: 'Audit TODA', terminal: P }),
  'PATCH /v1/admin/todas/:id': async (t, me) => t.http.patch(`/v1/admin/todas/${await seedToda(P, LINE)}`).set(me.auth).send({ name: 'Renamed TODA' }),
  'POST /v1/admin/todas/:id/lines': async (t, me) => t.http.post(`/v1/admin/todas/${await seedToda(P, LINE)}/lines`).set(me.auth).send({ name: 'Second line', path: LINE }),
  'PATCH /v1/admin/lines/:lineId': async (t, me) => {
    const line = await TodaLineModel.findOne({ todaId: await seedToda(P, LINE) }).lean()
    return t.http.patch(`/v1/admin/lines/${line!._id}`).set(me.auth).send({ name: 'Renamed line' })
  },
  'DELETE /v1/admin/lines/:lineId': async (t, me) => {
    const todaId = await seedToda(P, LINE)
    const extra = await TodaLineModel.create({ todaId, name: 'Spare', path: { type: 'LineString', coordinates: LINE }, stops: [], isMain: false })
    return t.http.delete(`/v1/admin/lines/${extra._id}`).set(me.auth)
  },
  'POST /v1/admin/todas/:id/president': async (t, me) => {
    const todaId = await seedToda(P, LINE)
    const d = await seedAccount(t.deps, 'driver', { todaId })
    return t.http.post(`/v1/admin/todas/${todaId}/president`).set(me.auth).send({ driverAccountId: d.id })
  },
  'POST /v1/todas/:id/invites': async (t, me) => {
    const todaId = await seedToda(P, LINE)
    return t.http.post(`/v1/todas/${todaId}/invites`).set(me.auth).send({ driverAccountId: (await seedAccount(t.deps, 'driver')).id })
  },
  'POST /v1/admin/fares': (t, me) => t.http.post('/v1/admin/fares').set(me.auth).send({ ...DEFAULT_FARE_CONFIG, regular: { ...DEFAULT_FARE_CONFIG.regular, baseFare: 30 } }),
  'PUT /v1/admin/schedule': (t, me) => t.http.put('/v1/admin/schedule').set(me.auth).send(WEEK),
  'POST /v1/admin/bookings/:id/cancel': async (t, me) => {
    const b = await Booking.create({
      kind: 'CLASSIC',
      status: 'requested',
      passengerId: new mongoose.Types.ObjectId(),
      partySize: 1,
      pickup: { point: P, label: 'Pickup' },
      faresVersion: 1,
      payment: { method: 'cash' },
      requestedAt: t.deps.now(),
    })
    return t.http.post(`/v1/admin/bookings/${b._id}/cancel`).set(me.auth).send({ reason: 'Duplicate booking' })
  },
  'PATCH /v1/admin/reports/:id': async (t, me) => {
    const r = await Report.create({ bookingId: new mongoose.Types.ObjectId(), reporterId: new mongoose.Types.ObjectId(), reporterKind: 'passenger', kind: 'rude', at: t.deps.now() })
    return t.http.patch(`/v1/admin/reports/${r._id}`).set(me.auth).send({ status: 'resolved', note: 'Talked to the driver' })
  },
  'POST /v1/admin/appeals/:id/decision': async (t, me) => {
    const p = await seedAccount(t.deps, 'passenger')
    await Account.updateOne({ _id: p.id }, { status: 'banned', statusReason: 'Spam' })
    const a = await Appeal.create({ accountId: p.id, role: 'passenger', type: 'ban', restrictionReason: 'Spam', text: 'It was my brother, sorry.', at: t.deps.now() })
    return t.http.post(`/v1/admin/appeals/${a._id}/decision`).set(me.auth).send({ decision: 'approved' })
  },
}

const mutations = adminMutations(makeTestApp().registry.list())

describe('every admin action writes an audit row', () => {
  it('finds the admin mutations in the registry', () => expect(mutations.length).toBeGreaterThanOrEqual(17))

  it('every admin mutation has a fixture, and every fixture names a live route', () => {
    expect(mutations.filter((m) => !FIXTURES[m]), 'admin routes with no audit fixture').toEqual([])
    expect(Object.keys(FIXTURES).filter((k) => !mutations.includes(k)), 'fixtures for routes that no longer exist').toEqual([])
  })

  for (const m of mutations) {
    it(`${m} leaves an audit row naming the admin`, async () => {
      const fixture = FIXTURES[m]
      if (!fixture) throw new Error(`no audit fixture for ${m}`)
      const t = makeTestApp()
      const me = await seedAccount(t.deps, 'superAdmin')
      const before = await AuditLog.countDocuments({ actorId: me.id })
      const res = await fixture(t, me)
      expect(res.status, JSON.stringify(res.body)).toBeLessThan(300)
      expect(await AuditLog.countDocuments({ actorId: me.id })).toBeGreaterThan(before)
    })
  }
})
