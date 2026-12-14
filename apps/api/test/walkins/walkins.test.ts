import { distM, planTrip, type LngLat } from '@todago/core'
import { describe, expect, it } from 'vitest'
import { Booking } from '../../src/modules/bookings/booking.model.ts'
import { DriverStateModel } from '../../src/modules/drivers/driver-state.model.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'
import { CENTRE, east, SM, testPack } from '../helpers/places.ts'
import { fakeRealtime } from '../helpers/realtime.ts'
import { approvedDriver, goOnline } from '../helpers/rides.ts'

useTestDb()

async function world(capacity: 4 | 6 = 4) {
  const t = makeTestApp()
  t.deps.realtime = fakeRealtime()
  const d = await approvedDriver(t.deps, { capacity })
  await goOnline(t.http, d.auth, CENTRE)
  return { t, d }
}
type W = Awaited<ReturnType<typeof world>>
const tick = (w: W, ms: number) => (w.t.deps.clock.at = new Date(w.t.deps.clock.at.getTime() + ms))
const fix = (w: W, point: LngLat, accuracyM = 5) => w.t.http.post('/v1/driver/location').set(w.d.auth).send({ point, accuracyM }).expect(200)
const step = (w: W, id: string, event: string) => w.t.http.post(`/v1/bookings/${id}/progress`).set(w.d.auth).send({ event })

/** Points every ~50 m along a polyline. */
function sample(coords: LngLat[], everyM: number): LngLat[] {
  const out: LngLat[] = [coords[0]!]
  let since = 0
  for (let i = 1; i < coords.length; i++) {
    since += distM(coords[i - 1]!, coords[i]!)
    if (since >= everyM) {
      out.push(coords[i]!)
      since = 0
    }
  }
  out.push(coords.at(-1)!)
  return out
}

describe('walk-ins', () => {
  it('a walk-in starts on trip and takes a seat', async () => {
    const w = await world()
    const res = await w.t.http.post('/v1/walkins').set(w.d.auth).send({ point: CENTRE })
    expect(res.status).toBe(201)
    expect(res.body.booking).toMatchObject({ kind: 'WALK_IN', status: 'on_trip', seats: 1, meterM: 0, fare: null, payment: { method: 'cash' }, passenger: null })
    expect(res.body.booking.allowed).toEqual(['drop_off'])
    expect((await DriverStateModel.findOne({ driverId: w.d.id }).lean())!.capacityUsed).toBe(1)
  })

  it('an offline driver or a full trike cannot add one', async () => {
    const w = await world()
    for (let i = 0; i < 4; i++) await w.t.http.post('/v1/walkins').set(w.d.auth).send({ point: CENTRE }).expect(201)
    const full = await w.t.http.post('/v1/walkins').set(w.d.auth).send({ point: CENTRE })
    expect(full.status).toBe(409)
    expect(full.body.error).toBe('no_seats')

    const w2 = await world()
    await DriverStateModel.updateOne({ driverId: w2.d.id }, { online: false })
    const off = await w2.t.http.post('/v1/walkins').set(w2.d.auth).send({ point: CENTRE })
    expect(off.status).toBe(409)
    expect(off.body.error).toBe('offline')
  })

  it('fixes along a road meter the road distance', async () => {
    const w = await world()
    const plan = planTrip(testPack, CENTRE, SM)
    if (plan.kind !== 'route') throw new Error(plan.kind)
    const id = (await w.t.http.post('/v1/walkins').set(w.d.auth).send({ point: plan.coords[0] })).body.booking.id
    for (const p of sample(plan.coords, 50).slice(1)) {
      tick(w, 5000)
      await fix(w, p)
    }
    const meterM = (await Booking.findById(id).lean())!.meterM!
    expect(meterM).toBeGreaterThan(plan.distanceM * 0.9)
    expect(meterM).toBeLessThan(plan.distanceM * 1.1)
  })

  it('a GPS jump adds nothing to the meter', async () => {
    const w = await world()
    const id = (await w.t.http.post('/v1/walkins').set(w.d.auth).send({ point: CENTRE })).body.booking.id
    tick(w, 3000)
    await fix(w, east(CENTRE, 2000))
    expect((await Booking.findById(id).lean())!.meterM).toBe(0)
    tick(w, 3000)
    await fix(w, east(CENTRE, 3)) // wobble, not movement
    expect((await Booking.findById(id).lean())!.meterM).toBe(0)
    const dropped = (await step(w, id, 'drop_off')).body.booking
    expect(dropped.fare.total).toBe(20)
  })

  it('a poor fix (accuracy over 35 m) adds nothing', async () => {
    const w = await world()
    const id = (await w.t.http.post('/v1/walkins').set(w.d.auth).send({ point: CENTRE })).body.booking.id
    tick(w, 10_000)
    await fix(w, east(CENTRE, 60), 80)
    expect((await Booking.findById(id).lean())!.meterM).toBe(0)
  })

  it('drop_off prices the metered distance; confirm_paid completes; earnings include it', async () => {
    const w = await world()
    const id = (await w.t.http.post('/v1/walkins').set(w.d.auth).send({ point: CENTRE })).body.booking.id
    await Booking.updateOne({ _id: id }, { meterM: 3200 })
    tick(w, 2000)
    await fix(w, east(CENTRE, 5)) // wobble: the drop-off point, nothing added
    const dropped = (await step(w, id, 'drop_off')).body.booking
    expect(dropped).toMatchObject({ status: 'awaiting_payment', distanceM: 3200, fare: { bookingType: 'WALK_IN', total: 30 } })
    expect(dropped.dropoff.point).toEqual(east(CENTRE, 5))
    expect((await DriverStateModel.findOne({ driverId: w.d.id }).lean())!.capacityUsed).toBe(0)
    await step(w, id, 'confirm_paid').expect(200)
    const earned = await w.t.http.get('/v1/driver/earnings').set(w.d.auth)
    expect(earned.body.total).toBe(30)
  })

  it("the driver can't cancel a walk-in", async () => {
    const w = await world()
    const id = (await w.t.http.post('/v1/walkins').set(w.d.auth).send({ point: CENTRE })).body.booking.id
    const res = await w.t.http.post(`/v1/bookings/${id}/cancel`).set(w.d.auth).send({ reason: 'mistake' })
    expect(res.status).toBe(403)
    expect(res.body.error).toBe('wrong_actor')
  })
})
