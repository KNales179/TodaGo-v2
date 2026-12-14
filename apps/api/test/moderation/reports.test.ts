import { describe, expect, it } from 'vitest'
import { AuditLog } from '../../src/lib/audit.ts'
import { Notification } from '../../src/modules/notifications/notification.model.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'
import { CENTRE, east } from '../helpers/places.ts'
import { fakeRealtime } from '../helpers/realtime.ts'
import { acceptedRide, approvedDriver, goOnline } from '../helpers/rides.ts'

useTestDb()

async function world() {
  const t = makeTestApp()
  t.deps.realtime = fakeRealtime()
  const d = await approvedDriver(t.deps)
  await goOnline(t.http, d.auth, east(CENTRE, 100))
  const { p, id } = await acceptedRide(t.deps, t.http, d)
  const admin = await seedAccount(t.deps, 'admin')
  return { t, d, p, id, admin }
}

describe('reports', () => {
  it("a ride's passenger or driver reports it once; a stranger can't", async () => {
    const w = await world()
    const res = await w.t.http.post('/v1/reports').set(w.p.auth).send({ bookingId: w.id, kind: 'overcharging' })
    expect(res.status).toBe(201)
    expect(res.body.report).toMatchObject({ bookingId: w.id, kind: 'overcharging', status: 'open', reporter: 'passenger' })
    const twice = await w.t.http.post('/v1/reports').set(w.p.auth).send({ bookingId: w.id, kind: 'rude' })
    expect(twice.status).toBe(409)
    expect(twice.body.error).toBe('already_reported')
    await w.t.http.post('/v1/reports').set(w.d.auth).send({ bookingId: w.id, kind: 'no_show' }).expect(201)
    const stranger = await seedAccount(w.t.deps, 'passenger')
    expect((await w.t.http.post('/v1/reports').set(stranger.auth).send({ bookingId: w.id, kind: 'rude' })).status).toBe(404)
  })

  it('other needs text', async () => {
    const w = await world()
    expect((await w.t.http.post('/v1/reports').set(w.p.auth).send({ bookingId: w.id, kind: 'other' })).status).toBe(400)
    await w.t.http.post('/v1/reports').set(w.p.auth).send({ bookingId: w.id, kind: 'other', text: 'Played loud music' }).expect(201)
  })

  it('admin moves it, it is audited, and closing it notifies the reporter', async () => {
    const w = await world()
    const id = (await w.t.http.post('/v1/reports').set(w.p.auth).send({ bookingId: w.id, kind: 'lost_item', text: 'Blue umbrella' })).body.report.id
    const list = await w.t.http.get('/v1/admin/reports?status=open').set(w.admin.auth)
    expect(list.body.items.map((r: { id: string }) => r.id)).toEqual([id])
    await w.t.http.patch(`/v1/admin/reports/${id}`).set(w.admin.auth).send({ status: 'in_progress', note: 'Calling the driver' }).expect(200)
    expect(await Notification.countDocuments({ accountId: w.p.id, kind: 'report_closed' })).toBe(0)
    const done = await w.t.http.patch(`/v1/admin/reports/${id}`).set(w.admin.auth).send({ status: 'resolved', note: 'Umbrella returned' })
    expect(done.body.report).toMatchObject({ status: 'resolved', note: 'Umbrella returned' })
    expect(await AuditLog.countDocuments({ targetId: id, action: { $in: ['report.in_progress', 'report.resolved'] } })).toBe(2)
    expect(await Notification.findOne({ accountId: w.p.id, kind: 'report_closed' }).lean()).toMatchObject({ data: { status: 'resolved' } })
  })
})
