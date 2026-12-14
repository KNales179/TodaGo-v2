import { describe, expect, it } from 'vitest'
import { Booking, SEATED_STATUSES } from '../../src/modules/bookings/booking.model.ts'
import { DriverStateModel } from '../../src/modules/drivers/driver-state.model.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'
import { CENTRE, east } from '../helpers/places.ts'
import { fakeRealtime } from '../helpers/realtime.ts'
import { approvedDriver, book, goOnline } from '../helpers/rides.ts'

useTestDb()

async function world() {
  const t = makeTestApp()
  t.deps.realtime = fakeRealtime()
  return t
}
type T = Awaited<ReturnType<typeof world>>

async function rideFor(t: T, bookingType = 'CLASSIC', partySize?: number) {
  const p = await seedAccount(t.deps, 'passenger')
  const res = await book(t.http, p.auth, { quote: { bookingType, ...(partySize ? { partySize } : {}) } })
  if (res.status !== 201) throw new Error(JSON.stringify(res.body))
  return { p, id: res.body.booking.id as string }
}
const used = async (driverId: string) => (await DriverStateModel.findOne({ driverId }).lean())!.capacityUsed
const seatedSum = async (driverId: string) =>
  (await Booking.find({ driverId, status: { $in: SEATED_STATUSES } }).lean()).reduce((n, b) => n + b.seats, 0)
const accept = (t: T, id: string, auth: Record<string, string>) => t.http.post(`/v1/bookings/${id}/accept`).set(auth)

describe('accept races', () => {
  it('parallel accepts: one winner, the loser keeps their seats', async () => {
    const t = await world()
    const a = await approvedDriver(t.deps)
    const b = await approvedDriver(t.deps)
    await goOnline(t.http, a.auth, east(CENTRE, 100))
    await goOnline(t.http, b.auth, east(CENTRE, 150))
    const { id } = await rideFor(t)
    const [x, y] = await Promise.all([accept(t, id, a.auth), accept(t, id, b.auth)])
    expect([x.status, y.status].sort()).toEqual([200, 409])
    expect([x.body.error, y.body.error]).toContain('offer_gone')
    const winner = x.status === 200 ? a : b
    const loser = x.status === 200 ? b : a
    expect(await used(winner.id)).toBe(1)
    expect(await used(loser.id)).toBe(0)
    expect(String((await Booking.findById(id).lean())!.driverId)).toBe(winner.id)
  })

  it("one driver's parallel accepts never overbook", async () => {
    const t = await world()
    const a = await approvedDriver(t.deps, { capacity: 4 })
    await goOnline(t.http, a.auth, east(CENTRE, 100))
    const r1 = await rideFor(t, 'GROUP', 3)
    const r2 = await rideFor(t, 'GROUP', 3)
    const [x, y] = await Promise.all([accept(t, r1.id, a.auth), accept(t, r2.id, a.auth)])
    expect([x.status, y.status].sort()).toEqual([200, 409])
    expect([x.body.error, y.body.error]).toContain('no_seats')
    expect(await used(a.id)).toBe(3)
  })

  it('a SOLO ride needs an empty trike and locks it', async () => {
    const t = await world()
    const a = await approvedDriver(t.deps, { capacity: 6 })
    await goOnline(t.http, a.auth, east(CENTRE, 100))
    const classic = await rideFor(t)
    const solo = await rideFor(t, 'SOLO')
    await accept(t, classic.id, a.auth).expect(200)
    const busy = await accept(t, solo.id, a.auth)
    expect(busy.status).toBe(409)
    expect(busy.body.error).toBe('no_seats')

    const b = await approvedDriver(t.deps, { capacity: 6 })
    await goOnline(t.http, b.auth, east(CENTRE, 120))
    const solo2 = await rideFor(t, 'SOLO')
    const got = await accept(t, solo2.id, b.auth)
    expect(got.body.booking.seats).toBe(6)
    expect(await used(b.id)).toBe(6)
    const after = await rideFor(t)
    expect((await accept(t, after.id, b.auth)).body.error).toBe('offer_gone') // not even offered: the trike is locked
    // Cancelling the SOLO ride gives the seats back and clears the lock.
    await t.http.post(`/v1/bookings/${solo2.id}/cancel`).set(solo2.p.auth).send({ reason: 'plans changed' }).expect(200)
    const state = (await DriverStateModel.findOne({ driverId: b.id }).lean())!
    expect(state).toMatchObject({ capacityUsed: 0, soloBookingId: null })
  })

  it('cancel racing accept leaves seats consistent', async () => {
    const t = await world()
    const a = await approvedDriver(t.deps, { capacity: 6 })
    await goOnline(t.http, a.auth, east(CENTRE, 100))
    for (let i = 0; i < 20; i++) {
      const r = await rideFor(t)
      const [acc, can] = await Promise.all([
        accept(t, r.id, a.auth),
        t.http.post(`/v1/bookings/${r.id}/cancel`).set(r.p.auth).send({ reason: 'race' }),
      ])
      expect([acc.status, can.status]).toContain(200)
      if (acc.status !== 200) expect(acc.body.error).toBe('offer_gone')
      if (can.status !== 200) expect(can.body.error).toMatch(/^(conflict|not_allowed)$/)
      // Keep the trike from filling up: cancel the ride the driver won.
      if (acc.status === 200 && can.status !== 200) await t.http.post(`/v1/bookings/${r.id}/cancel`).set(a.auth).send({ reason: 'test cleanup' }).expect(200)
      expect(await used(a.id)).toBe(await seatedSum(a.id))
    }
    expect(await used(a.id)).toBe(0)
  })

  it('cancel from assigned gives the seats back', async () => {
    const t = await world()
    const a = await approvedDriver(t.deps)
    await goOnline(t.http, a.auth, east(CENTRE, 100))
    const r = await rideFor(t, 'GROUP', 3)
    await accept(t, r.id, a.auth).expect(200)
    expect(await used(a.id)).toBe(3)
    await t.http.post(`/v1/bookings/${r.id}/cancel`).set(a.auth).send({ reason: 'flat tyre' }).expect(200)
    expect(await used(a.id)).toBe(0)
  })
})
