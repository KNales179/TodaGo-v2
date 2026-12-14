import { planTrip } from '@todago/core'
import { describe, expect, it } from 'vitest'
import { runSweep } from '../../src/lib/sweep.ts'
import { DriverProfile } from '../../src/modules/accounts/profiles.model.ts'
import { Booking, BookingEvent } from '../../src/modules/bookings/booking.model.ts'
import { DriverStateModel } from '../../src/modules/drivers/driver-state.model.ts'
import { Notification } from '../../src/modules/notifications/notification.model.ts'
import { saveSchedule } from '../../src/modules/schedule/schedule.model.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'
import { CENTRE, east, SM, testPack } from '../helpers/places.ts'
import { fakeRealtime } from '../helpers/realtime.ts'
import { approvedDriver, book, goOnline, seedToda } from '../helpers/rides.ts'

useTestDb()

const later = (t: { deps: { clock: { at: Date } } }, ms: number) => (t.deps.clock.at = new Date(t.deps.clock.at.getTime() + ms))
const offerIds = (rt: ReturnType<typeof fakeRealtime>, id: string) => rt.to(id, 'ride:offer').map((o) => (o as { bookingId: string }).bookingId)

async function world(opts: { toda?: boolean } = {}) {
  const t = makeTestApp()
  const rt = fakeRealtime()
  t.deps.realtime = rt
  let todaId: string | null = null
  if (opts.toda) {
    const plan = planTrip(testPack, CENTRE, SM)
    if (plan.kind !== 'route') throw new Error(plan.kind)
    todaId = await seedToda(CENTRE, plan.coords)
  }
  const p = await seedAccount(t.deps, 'passenger')
  return { t, rt, p, todaId }
}

describe('offers', () => {
  it('a TODA ride goes to drivers in its zone first, then everyone after 45 s', async () => {
    const { t, rt, p, todaId } = await world({ toda: true })
    const a = await approvedDriver(t.deps)
    const b = await approvedDriver(t.deps)
    await goOnline(t.http, a.auth, east(CENTRE, 30)) // in the TODA's zone
    await goOnline(t.http, b.auth, east(CENTRE, 600)) // nearby, outside the zone
    const ride = (await book(t.http, p.auth)).body.booking
    expect(ride).toMatchObject({ todaId, zone: 'INTODA' })
    expect(offerIds(rt, a.id)).toEqual([ride.id])
    expect(offerIds(rt, b.id)).toEqual([])
    expect(rt.to(a.id, 'ride:offer')[0]).toMatchObject({ bookingId: ride.id, kind: 'CLASSIC', seats: 1, fareTotal: ride.fare.total, todaId })

    later(t, 44_000)
    await runSweep(t.deps)
    expect(offerIds(rt, b.id)).toEqual([])
    later(t, 1_000)
    await runSweep(t.deps)
    expect(offerIds(rt, b.id)).toEqual([ride.id])
    expect(offerIds(rt, a.id)).toEqual([ride.id]) // not offered twice
  })

  it('a ride with no TODA goes to everyone at once', async () => {
    const { t, rt, p } = await world()
    const a = await approvedDriver(t.deps)
    const b = await approvedDriver(t.deps)
    await goOnline(t.http, a.auth, east(CENTRE, 30))
    await goOnline(t.http, b.auth, east(CENTRE, 600))
    const ride = (await book(t.http, p.auth)).body.booking
    expect(ride.zone).toBe('FAR')
    expect(offerIds(rt, a.id)).toEqual([ride.id])
    expect(offerIds(rt, b.id)).toEqual([ride.id])
  })

  it('far, stale, offline, full and schedule-closed drivers get nothing; a GCash ride skips drivers without GCash', async () => {
    const { t, rt, p } = await world()
    const far = await approvedDriver(t.deps)
    const stale = await approvedDriver(t.deps)
    const offline = await approvedDriver(t.deps)
    const full = await approvedDriver(t.deps)
    const green = await approvedDriver(t.deps, { trikeColor: 'green' })
    const noGcash = await approvedDriver(t.deps, { gcash: null })
    await goOnline(t.http, stale.auth, east(CENTRE, 100))
    later(t, 61_000)
    await goOnline(t.http, far.auth, east(CENTRE, 3500))
    await goOnline(t.http, offline.auth, east(CENTRE, 100))
    await t.http.post('/v1/driver/online').set(offline.auth).send({ online: false }).expect(200)
    await goOnline(t.http, full.auth, east(CENTRE, 100))
    await DriverStateModel.updateOne({ driverId: full.id }, { capacityUsed: 4 })
    await goOnline(t.http, green.auth, east(CENTRE, 100))
    await goOnline(t.http, noGcash.auth, east(CENTRE, 100))
    const days = { monday: [], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [], sunday: [] }
    await saveSchedule({ days: { ...days, monday: [{ start: '00:00', end: '24:00', allowed: 'yellow' }] } })

    const ride = (await book(t.http, p.auth, { book: { payment: 'gcash' } })).body.booking
    for (const d of [far, stale, offline, full, green, noGcash]) expect(offerIds(rt, d.id), d.email).toEqual([])
    // A cash ride does reach the driver without GCash.
    const p2 = await seedAccount(t.deps, 'passenger')
    const cash = (await book(t.http, p2.auth)).body.booking
    expect(offerIds(rt, noGcash.id)).toEqual([cash.id])
    expect(ride.id).not.toBe(cash.id)
  })

  it('a banned driver gets nothing', async () => {
    const { t, rt, p } = await world()
    const d = await approvedDriver(t.deps)
    await goOnline(t.http, d.auth, east(CENTRE, 100))
    const { Account } = await import('../../src/modules/accounts/account.model.ts')
    await Account.updateOne({ _id: d.id }, { status: 'banned' })
    await book(t.http, p.auth)
    expect(offerIds(rt, d.id)).toEqual([])
  })

  it('skip hides the ride from that driver for good; offers list only open offers', async () => {
    const { t, rt, p } = await world()
    const a = await approvedDriver(t.deps)
    await goOnline(t.http, a.auth, east(CENTRE, 100))
    const r1 = (await book(t.http, p.auth)).body.booking
    const p2 = await seedAccount(t.deps, 'passenger')
    const r2 = (await book(t.http, p2.auth)).body.booking
    let list = (await t.http.get('/v1/driver/offers').set(a.auth)).body.items
    expect(list.map((o: { bookingId: string }) => o.bookingId).sort()).toEqual([r1.id, r2.id].sort())
    await t.http.post(`/v1/bookings/${r1.id}/skip`).set(a.auth).expect(200)
    later(t, 50_000)
    await runSweep(t.deps)
    expect(offerIds(rt, a.id).filter((id) => id === r1.id)).toHaveLength(1)
    await t.http.post(`/v1/bookings/${r2.id}/cancel`).set(p2.auth).send({ reason: 'no longer needed' }).expect(200)
    list = (await t.http.get('/v1/driver/offers').set(a.auth)).body.items
    expect(list).toEqual([])
    const accept = await t.http.post(`/v1/bookings/${r1.id}/accept`).set(a.auth)
    expect(accept.status).toBe(409)
    expect(accept.body.error).toBe('offer_gone')
  })
})

describe('accept', () => {
  it('the driver gets the ride, the GCash number is copied, the others are withdrawn, the passenger is told', async () => {
    const { t, rt, p } = await world()
    const a = await approvedDriver(t.deps, { gcash: '+639171234000' })
    const b = await approvedDriver(t.deps)
    await goOnline(t.http, a.auth, east(CENTRE, 100))
    await goOnline(t.http, b.auth, east(CENTRE, 200))
    const ride = (await book(t.http, p.auth, { book: { payment: 'gcash' } })).body.booking
    const res = await t.http.post(`/v1/bookings/${ride.id}/accept`).set(a.auth)
    expect(res.status).toBe(200)
    expect(res.body.booking).toMatchObject({ status: 'assigned', seats: 1, payment: { gcashNumber: '+639171234000' }, passenger: { name: expect.any(String) } })
    expect(res.body.booking.allowed.sort()).toEqual(['arrive', 'cancel'])
    expect(rt.to(b.id, 'ride:offer_withdrawn')).toEqual([{ bookingId: ride.id }])
    expect(rt.to(a.id, 'ride:offer_withdrawn')).toEqual([])
    expect(rt.to(p.id, 'ride:updated').at(-1)).toMatchObject({ status: 'assigned', driver: { id: a.id, plate: expect.any(String) } })
    expect(await Notification.countDocuments({ accountId: p.id, kind: 'ride_accepted' })).toBe(1)
    expect((await DriverStateModel.findOne({ driverId: a.id }).lean())!.capacityUsed).toBe(1)

    await DriverProfile.updateOne({ accountId: a.id }, { 'payout.gcashNumber': '+639179999999' })
    expect((await Booking.findById(ride.id).lean())!.payment!.gcash).toEqual({ number: '+639171234000' })
  })

  it('accept needs an offer', async () => {
    const { t, p } = await world()
    const a = await approvedDriver(t.deps)
    const ride = (await book(t.http, p.auth)).body.booking
    await goOnline(t.http, a.auth, east(CENTRE, 100))
    const res = await t.http.post(`/v1/bookings/${ride.id}/accept`).set(a.auth)
    expect(res.status).toBe(409)
    expect(res.body.error).toBe('offer_gone')
  })

  it('an offline driver cannot accept', async () => {
    const { t, p } = await world()
    const a = await approvedDriver(t.deps)
    await goOnline(t.http, a.auth, east(CENTRE, 100))
    const ride = (await book(t.http, p.auth)).body.booking
    await t.http.post('/v1/driver/online').set(a.auth).send({ online: false })
    const res = await t.http.post(`/v1/bookings/${ride.id}/accept`).set(a.auth)
    expect(res.status).toBe(409)
    expect(res.body.error).toBe('offline')
  })
})

describe('the sweep', () => {
  it('expires a ride after 5 min and tells everyone', async () => {
    const { t, rt, p } = await world()
    const a = await approvedDriver(t.deps)
    await goOnline(t.http, a.auth, east(CENTRE, 100))
    const ride = (await book(t.http, p.auth)).body.booking
    later(t, 299_000)
    expect((await runSweep(t.deps)).expired).toBe(0)
    later(t, 1_000)
    expect((await runSweep(t.deps)).expired).toBe(1)
    expect((await Booking.findById(ride.id).lean())!.status).toBe('expired')
    expect(await BookingEvent.countDocuments({ bookingId: ride.id, event: 'expire', actorKind: 'system' })).toBe(1)
    expect(await Notification.countDocuments({ accountId: p.id, kind: 'ride_expired' })).toBe(1)
    expect(rt.to(a.id, 'ride:offer_withdrawn')).toEqual([{ bookingId: ride.id }])
  })

  it('stale online drivers go offline after 10 min', async () => {
    const { t } = await world()
    const a = await approvedDriver(t.deps)
    await goOnline(t.http, a.auth, east(CENTRE, 100))
    later(t, 600_000)
    expect((await runSweep(t.deps)).offline).toBe(0)
    later(t, 1)
    expect((await runSweep(t.deps)).offline).toBe(1)
    expect((await DriverStateModel.findOne({ driverId: a.id }).lean())!.online).toBe(false)
  })

  it('a double sweep changes nothing', async () => {
    const { t, p } = await world()
    const a = await approvedDriver(t.deps)
    await book(t.http, p.auth)
    await goOnline(t.http, a.auth, east(CENTRE, 100))
    const first = await runSweep(t.deps)
    expect(first.offered).toBe(1)
    const [x, y] = await Promise.all([runSweep(t.deps), runSweep(t.deps)])
    expect(x.offered + y.offered).toBe(0)
  })
})
