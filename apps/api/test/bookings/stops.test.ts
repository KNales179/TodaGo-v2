import type { LngLat } from '@todago/core'
import { describe, expect, it } from 'vitest'
import { Booking } from '../../src/modules/bookings/booking.model.ts'
import { DriverStateModel } from '../../src/modules/drivers/driver-state.model.ts'
import { Notification } from '../../src/modules/notifications/notification.model.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'
import { CENTRE, east, north } from '../helpers/places.ts'
import { fakeRealtime } from '../helpers/realtime.ts'
import { approvedDriver, book, goOnline } from '../helpers/rides.ts'

useTestDb()

async function world() {
  const t = makeTestApp()
  const rt = fakeRealtime()
  t.deps.realtime = rt
  const d = await approvedDriver(t.deps, { capacity: 6 })
  await goOnline(t.http, d.auth, east(CENTRE, 100))
  return { t, rt, d }
}
type W = Awaited<ReturnType<typeof world>>

/** A passenger's ride, accepted by the world's driver. Pickup and drop-off can be moved after booking. */
async function accepted(w: W, at?: { pickup?: LngLat; dropoff?: LngLat }) {
  const p = await seedAccount(w.t.deps, 'passenger')
  const id = (await book(w.t.http, p.auth)).body.booking.id as string
  if (at) {
    const b = (await Booking.findById(id).lean())!
    await Booking.updateOne(
      { _id: id },
      { stops: b.stops.map((s) => ({ ...s, point: s.kind === 'pickup' ? (at.pickup ?? s.point) : (at.dropoff ?? s.point) })) },
    )
  }
  await w.t.http.post(`/v1/bookings/${id}/accept`).set(w.d.auth).expect(200)
  return { p, id }
}
const progress = (w: W, id: string, event: string, auth = w.d.auth) => w.t.http.post(`/v1/bookings/${id}/progress`).set(auth).send({ event })
const later = (w: W, ms: number) => (w.t.deps.clock.at = new Date(w.t.deps.clock.at.getTime() + ms))

describe('progress', () => {
  it('arrive → board → drop_off moves the status and the stops', async () => {
    const w = await world()
    const { p, id } = await accepted(w)
    expect((await progress(w, id, 'arrive')).body.booking.status).toBe('arrived')
    expect(await Notification.countDocuments({ accountId: p.id, kind: 'driver_arrived' })).toBe(1)
    const boarded = (await progress(w, id, 'board')).body.booking
    expect(boarded.status).toBe('on_trip')
    expect(boarded.stops.find((s: { kind: string }) => s.kind === 'pickup').doneAt).toBe(w.t.deps.now().toISOString())
    const dropped = (await progress(w, id, 'drop_off')).body.booking
    expect(dropped.status).toBe('awaiting_payment')
    expect(dropped.stops.every((s: { doneAt: string | null }) => s.doneAt)).toBe(true)
    expect((await DriverStateModel.findOne({ driverId: w.d.id }).lean())!.capacityUsed).toBe(0)
  })

  it('a passenger sending progress → 403 wrong_actor; another driver → 404; a bad event → 400', async () => {
    const w = await world()
    const { p, id } = await accepted(w)
    const other = await approvedDriver(w.t.deps)
    expect((await progress(w, id, 'arrive', p.auth)).status).toBe(403)
    expect((await progress(w, id, 'arrive', p.auth)).body.error).toBe('wrong_actor')
    expect((await progress(w, id, 'arrive', other.auth)).status).toBe(404)
    expect((await progress(w, id, 'cancel')).status).toBe(400)
  })

  it('driver cancel from arrived needs a reason, frees seats, tells the passenger', async () => {
    const w = await world()
    const { p, id } = await accepted(w)
    await progress(w, id, 'arrive').expect(200)
    expect((await w.t.http.post(`/v1/bookings/${id}/cancel`).set(w.d.auth).send({})).status).toBe(400)
    await w.t.http.post(`/v1/bookings/${id}/cancel`).set(w.d.auth).send({ reason: 'Passenger not at pickup' }).expect(200)
    expect((await DriverStateModel.findOne({ driverId: w.d.id }).lean())!.capacityUsed).toBe(0)
    expect(await Notification.findOne({ accountId: p.id, kind: 'ride_cancelled' }).lean()).toMatchObject({ data: { reason: 'Passenger not at pickup' } })
    expect(w.rt.to(p.id, 'ride:updated').at(-1)).toMatchObject({ status: 'cancelled', cancelReason: 'Passenger not at pickup' })
  })
})

describe('the stop list', () => {
  it('drop-offs are listed only after their pickup; the rest nearest first; the driver can reorder', async () => {
    const w = await world()
    const here = east(CENTRE, 100)
    const a = await accepted(w, { pickup: east(here, 300), dropoff: north(here, 2000) })
    const b = await accepted(w, { pickup: east(here, 100), dropoff: north(here, 1000) })
    let stops = (await w.t.http.get('/v1/driver/stops').set(w.d.auth)).body.items
    expect(stops.map((s: { bookingId: string; kind: string }) => `${s.bookingId === a.id ? 'a' : 'b'}:${s.kind}`)).toEqual(['b:pickup', 'a:pickup'])

    await progress(w, a.id, 'arrive').expect(200)
    await progress(w, a.id, 'board').expect(200)
    stops = (await w.t.http.get('/v1/driver/stops').set(w.d.auth)).body.items
    expect(stops.map((s: { bookingId: string; kind: string }) => `${s.bookingId === a.id ? 'a' : 'b'}:${s.kind}`)).toEqual(['b:pickup', 'a:dropoff'])

    const aDrop = stops[1].id
    await w.t.http.put('/v1/driver/stops/order').set(w.d.auth).send({ stopIds: ['nope', aDrop] }).expect(200)
    stops = (await w.t.http.get('/v1/driver/stops').set(w.d.auth)).body.items
    expect(stops.map((s: { id: string }) => s.id)[0]).toBe(aDrop)
  })

  it("the driver's location reaches the passengers of assigned, arrived and on-trip rides only", async () => {
    const w = await world()
    const one = await accepted(w)
    const done = await accepted(w)
    for (const e of ['arrive', 'board', 'drop_off']) await progress(w, done.id, e).expect(200)
    later(w, 2000)
    await w.t.http.post('/v1/driver/location').set(w.d.auth).send({ point: east(CENTRE, 140), accuracyM: 6 }).expect(200)
    expect(w.rt.to(one.p.id, 'ride:driver_location')).toEqual([{ bookingId: one.id, point: east(CENTRE, 140) }])
    expect(w.rt.to(done.p.id, 'ride:driver_location')).toEqual([])
  })

  it('dispatch heading uses the next drop-off', async () => {
    const w = await world()
    // The driver carries a rider to the south-west; SM City Lucena is to the north-east.
    const carried = await accepted(w, { dropoff: [CENTRE[0] - 0.012, CENTRE[1] - 0.012] })
    await progress(w, carried.id, 'arrive').expect(200)
    await progress(w, carried.id, 'board').expect(200)
    const p = await seedAccount(w.t.deps, 'passenger')
    const south = (await book(w.t.http, p.auth)).body.booking
    expect(w.rt.to(w.d.id, 'ride:offer').map((o) => (o as { bookingId: string }).bookingId)).not.toContain(south.id)

    // Heading the same way, the ride is offered.
    const w2 = await world()
    const along = await accepted(w2, { dropoff: [CENTRE[0] + 0.02, CENTRE[1] + 0.02] })
    await progress(w2, along.id, 'arrive').expect(200)
    await progress(w2, along.id, 'board').expect(200)
    const p2 = await seedAccount(w2.t.deps, 'passenger')
    const ne = (await book(w2.t.http, p2.auth)).body.booking
    expect(w2.rt.to(w2.d.id, 'ride:offer').map((o) => (o as { bookingId: string }).bookingId)).toContain(ne.id)
  })
})
