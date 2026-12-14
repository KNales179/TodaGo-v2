import { describe, expect, it } from 'vitest'
import { DriverStateModel } from '../../src/modules/drivers/driver-state.model.ts'
import { saveSchedule } from '../../src/modules/schedule/schedule.model.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'
import { emitAck, live, useLive } from '../helpers/live.ts'
import { CENTRE, east } from '../helpers/places.ts'
import { approvedDriver, seedToda } from '../helpers/rides.ts'

useTestDb()
useLive()

const EMPTY_WEEK = { monday: [], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [], sunday: [] }

describe('driver online state', () => {
  it('an unverified driver cannot go online', async () => {
    const t = makeTestApp()
    const d = await seedAccount(t.deps, 'driver')
    const res = await t.http.post('/v1/driver/online').set(d.auth).send({ online: true })
    expect(res.status).toBe(403)
    expect(res.body.error).toBe('driver_unverified')
  })

  it('the schedule can close going online', async () => {
    const t = makeTestApp()
    const d = await approvedDriver(t.deps) // yellow; the test clock is Monday 16:00 in Lucena
    await saveSchedule({ days: { ...EMPTY_WEEK, monday: [{ start: '12:00', end: '24:00', allowed: 'green' }] } })
    const res = await t.http.post('/v1/driver/online').set(d.auth).send({ online: true })
    expect(res.status).toBe(403)
    expect(res.body.error).toBe('schedule_closed')
  })

  it('online then offline', async () => {
    const t = makeTestApp()
    const d = await approvedDriver(t.deps, { capacity: 6 })
    const on = await t.http.post('/v1/driver/online').set(d.auth).send({ online: true })
    expect(on.status).toBe(200)
    expect(on.body.state).toMatchObject({ online: true, capacityTotal: 6, capacityUsed: 0, zoneTodaId: null })
    const off = await t.http.post('/v1/driver/online').set(d.auth).send({ online: false })
    expect(off.body.state.online).toBe(false)
    expect((await t.http.get('/v1/driver/state').set(d.auth)).body.state.online).toBe(false)
  })

  it('a fix sets position and zone', async () => {
    const t = makeTestApp()
    const todaId = await seedToda(CENTRE, [CENTRE, east(CENTRE, 2000)])
    const d = await approvedDriver(t.deps)
    await t.http.post('/v1/driver/online').set(d.auth).send({ online: true }).expect(200)
    const near = await t.http.post('/v1/driver/location').set(d.auth).send({ point: east(CENTRE, 50), accuracyM: 8 })
    expect(near.body).toEqual({ accepted: true })
    let s = await DriverStateModel.findOne({ driverId: d.id }).lean()
    expect(s).toMatchObject({ zoneTodaId: expect.anything(), accuracyM: 8 })
    expect(String(s!.zoneTodaId)).toBe(todaId)
    expect(s!.location!.coordinates).toEqual(east(CENTRE, 50))

    t.deps.clock.at = new Date(t.deps.clock.at.getTime() + 2000)
    await t.http.post('/v1/driver/location').set(d.auth).send({ point: east(CENTRE, 2000), accuracyM: 8 }).expect(200)
    s = await DriverStateModel.findOne({ driverId: d.id }).lean()
    expect(s!.zoneTodaId).toBeNull()
    expect(s!.lastSeenAt).toEqual(t.deps.now())
  })

  it('fixes under 1 s apart are ignored', async () => {
    const t = makeTestApp()
    const d = await approvedDriver(t.deps)
    await t.http.post('/v1/driver/location').set(d.auth).send({ point: CENTRE, accuracyM: 8 }).expect(200)
    t.deps.clock.at = new Date(t.deps.clock.at.getTime() + 999)
    const res = await t.http.post('/v1/driver/location').set(d.auth).send({ point: east(CENTRE, 30), accuracyM: 8 })
    expect(res.body).toEqual({ accepted: false })
    expect((await DriverStateModel.findOne({ driverId: d.id }).lean())!.location!.coordinates).toEqual(CENTRE)
  })

  it('a bad fix is refused', async () => {
    const t = makeTestApp()
    const d = await approvedDriver(t.deps)
    const res = await t.http.post('/v1/driver/location').set(d.auth).send({ point: [500, 13], accuracyM: 8 })
    expect(res.status).toBe(400)
  })

  it('a fix also arrives over the socket; a passenger cannot send one', async () => {
    const l = await live()
    const d = await approvedDriver(l.deps)
    const p = await seedAccount(l.deps, 'passenger')
    const ds = await l.connect(d.token)
    expect(await emitAck(ds, 'driver:location', { point: CENTRE, accuracyM: 5 })).toEqual({ ok: true, accepted: true })
    expect((await DriverStateModel.findOne({ driverId: d.id }).lean())!.location!.coordinates).toEqual(CENTRE)
    expect(await emitAck(ds, 'driver:location', { point: 'nowhere' })).toEqual({ error: 'validation_failed' })
    const ps = await l.connect(p.token)
    expect(await emitAck(ps, 'driver:location', { point: CENTRE, accuracyM: 5 })).toEqual({ error: 'forbidden' })
  })
})

describe('going offline', () => {
  it('a driver with an active ride cannot go offline', async () => {
    const { Booking } = await import('../../src/modules/bookings/booking.model.ts')
    const { book } = await import('../helpers/rides.ts')
    const t = makeTestApp()
    const d = await approvedDriver(t.deps)
    const p = await seedAccount(t.deps, 'passenger')
    await t.http.post('/v1/driver/online').set(d.auth).send({ online: true }).expect(200)
    const b = (await book(t.http, p.auth)).body.booking
    await Booking.updateOne({ _id: b.id }, { status: 'assigned', driverId: d.id })
    const res = await t.http.post('/v1/driver/online').set(d.auth).send({ online: false })
    expect(res.status).toBe(409)
    expect(res.body.error).toBe('has_active_rides')
  })
})
