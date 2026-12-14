// The stage 3 "done when": a scripted ride on a real server, with every side listening on its socket.
// Two drivers race to accept, a cancel, a group, a solo, an expiry, and earnings that match.
import { planTrip } from '@todago/core'
import { describe, expect, it } from 'vitest'
import { runSweep } from '../../src/lib/sweep.ts'
import { Booking } from '../../src/modules/bookings/booking.model.ts'
import { DriverStateModel } from '../../src/modules/drivers/driver-state.model.ts'
import { freshAuth, seedAccount } from '../helpers/accounts.ts'
import { useTestDb } from '../helpers/db.ts'
import { collect, emitAck, live, useLive } from '../helpers/live.ts'
import { CENTRE, east, SM, testPack } from '../helpers/places.ts'
import { approvedDriver, book, goOnline, seedToda } from '../helpers/rides.ts'

useTestDb()
useLive()

type Ev = { bookingId?: string; id?: string; status?: string; kind?: string; text?: string }

/** Waits until `check` passes (events arrive asynchronously). */
async function eventually(check: () => void, ms = 3000) {
  const end = Date.now() + ms
  for (;;) {
    try {
      return check()
    } catch (err) {
      if (Date.now() > end) throw err
      await new Promise((r) => setTimeout(r, 20))
    }
  }
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('a full day of rides', () => {
  it('runs end to end with socket events', async () => {
    const l = await live()
    const { deps, http } = l
    const plan = planTrip(testPack, CENTRE, SM)
    if (plan.kind !== 'route') throw new Error(plan.kind)
    const todaId = await seedToda(CENTRE, plan.coords, 'Centre TODA')

    // Two drivers waiting at the terminal: A has 4 seats, B has 6.
    const A = await approvedDriver(deps, { capacity: 4 })
    const B = await approvedDriver(deps, { capacity: 6 })
    await goOnline(http, A.auth, east(CENTRE, 30))
    await goOnline(http, B.auth, east(CENTRE, 60))
    const aSock = await l.connect(A.token)
    const bSock = await l.connect(B.token)
    const aOffers = collect<Ev>(aSock, 'ride:offer')
    const bOffers = collect<Ev>(bSock, 'ride:offer')
    const aGone = collect<Ev>(aSock, 'ride:offer_withdrawn')
    const bGone = collect<Ev>(bSock, 'ride:offer_withdrawn')

    // 1. A passenger books a GCash CLASSIC ride from the terminal: both drivers in the zone get it.
    const p1 = await seedAccount(deps, 'passenger')
    const p1Sock = await l.connect(p1.token)
    const p1Updates = collect<Ev>(p1Sock, 'ride:updated')
    const p1Notes = collect<Ev>(p1Sock, 'notification')
    const r1 = (await book(http, p1.auth, { book: { payment: 'gcash' } })).body.booking
    expect(r1).toMatchObject({ todaId, zone: 'INTODA', status: 'requested' })
    await eventually(() => {
      expect(aOffers.map((o) => o.bookingId)).toContain(r1.id)
      expect(bOffers.map((o) => o.bookingId)).toContain(r1.id)
    })

    // 2. Both accept at the same moment: one wins, the other is told it's gone.
    const [x, y] = await Promise.all([http.post(`/v1/bookings/${r1.id}/accept`).set(A.auth), http.post(`/v1/bookings/${r1.id}/accept`).set(B.auth)])
    expect([x.status, y.status].sort()).toEqual([200, 409])
    const winner = x.status === 200 ? A : B
    const loserGone = x.status === 200 ? bGone : aGone
    const winnerSock = x.status === 200 ? aSock : bSock
    await eventually(() => {
      expect(loserGone.map((g) => g.bookingId)).toContain(r1.id)
      expect(p1Updates.at(-1)).toMatchObject({ id: r1.id, status: 'assigned' })
      expect(p1Notes.map((n) => n.kind)).toContain('ride_accepted')
    })

    // 3. Chat both ways and the driver's location on the passenger's map.
    const wChat = collect<Ev>(winnerSock, 'chat:message')
    const pChat = collect<Ev>(p1Sock, 'chat:message')
    const pLoc = collect<Ev>(p1Sock, 'ride:driver_location')
    await http.post(`/v1/bookings/${r1.id}/messages`).set(p1.auth).send({ text: 'Nasa waiting shed po ako' }).expect(201)
    await http.post(`/v1/bookings/${r1.id}/messages`).set(winner.auth).send({ text: 'Malapit na po' }).expect(201)
    deps.clock.at = new Date(deps.clock.at.getTime() + 2000)
    expect(await emitAck(winnerSock, 'driver:location', { point: east(CENTRE, 20), accuracyM: 5 })).toEqual({ ok: true, accepted: true })
    await eventually(() => {
      expect(wChat.map((m) => m.text)).toEqual(['Nasa waiting shed po ako'])
      expect(pChat.map((m) => m.text)).toEqual(['Malapit na po'])
      expect(pLoc.at(-1)).toMatchObject({ bookingId: r1.id })
    })

    // 4. Arrive, board, "I've paid", drop off, confirm: completed. Then a rating.
    const step = (id: string, who: { auth: Record<string, string> }, event: string) => http.post(`/v1/bookings/${id}/progress`).set(who.auth).send({ event }).expect(200)
    await step(r1.id, winner, 'arrive')
    await step(r1.id, winner, 'board')
    await http.post(`/v1/bookings/${r1.id}/paid`).set(p1.auth).expect(200)
    await step(r1.id, winner, 'drop_off')
    await step(r1.id, winner, 'confirm_paid')
    await eventually(() => expect(p1Updates.at(-1)).toMatchObject({ id: r1.id, status: 'completed' }))
    await http.post(`/v1/bookings/${r1.id}/rating`).set(p1.auth).send({ stars: 5 }).expect(201)

    // 5. A second passenger books and cancels while it's still requested: both offers are withdrawn.
    const p2 = await seedAccount(deps, 'passenger')
    const r2 = (await book(http, p2.auth)).body.booking
    await eventually(() => expect(aOffers.map((o) => o.bookingId)).toContain(r2.id))
    await http.post(`/v1/bookings/${r2.id}/cancel`).set(p2.auth).send({ reason: 'Nakasakay na po ako' }).expect(200)
    await eventually(() => {
      expect(aGone.map((g) => g.bookingId)).toContain(r2.id)
      expect(bGone.map((g) => g.bookingId)).toContain(r2.id)
    })

    // 6. With B off duty, a GROUP of 3 and a CLASSIC share A's 4 seats; a third ride is not offered to A.
    await http.post('/v1/driver/online').set(B.auth).send({ online: false }).expect(200)
    const p3 = await seedAccount(deps, 'passenger')
    const group = (await book(http, p3.auth, { quote: { bookingType: 'GROUP', partySize: 3 } })).body.booking
    await http.post(`/v1/bookings/${group.id}/accept`).set(A.auth).expect(200)
    const p4 = await seedAccount(deps, 'passenger')
    const classic = (await book(http, p4.auth)).body.booking
    await http.post(`/v1/bookings/${classic.id}/accept`).set(A.auth).expect(200)
    expect((await DriverStateModel.findOne({ driverId: A.id }).lean())!.capacityUsed).toBe(4)
    const p5 = await seedAccount(deps, 'passenger')
    const third = (await book(http, p5.auth)).body.booking
    await wait(100)
    expect(aOffers.map((o) => o.bookingId)).not.toContain(third.id)

    // 7. B comes back. A SOLO ride goes only to the empty trike, and locks it until drop-off.
    await http.post('/v1/driver/online').set(B.auth).send({ online: true }).expect(200)
    const p6 = await seedAccount(deps, 'passenger')
    const solo = (await book(http, p6.auth, { quote: { bookingType: 'SOLO' } })).body.booking
    await eventually(() => expect(bOffers.map((o) => o.bookingId)).toContain(solo.id))
    expect(aOffers.map((o) => o.bookingId)).not.toContain(solo.id)
    const soloTaken = await http.post(`/v1/bookings/${solo.id}/accept`).set(B.auth)
    expect(soloTaken.body.booking).toMatchObject({ status: 'assigned', seats: 6 })
    const p7 = await seedAccount(deps, 'passenger')
    const blocked = (await book(http, p7.auth)).body.booking
    await wait(100)
    expect(bOffers.map((o) => o.bookingId)).not.toContain(blocked.id)
    for (const e of ['arrive', 'board', 'drop_off']) await step(solo.id, B, e)
    expect(await DriverStateModel.findOne({ driverId: B.id }).lean()).toMatchObject({ capacityUsed: 0, soloBookingId: null })
    await step(solo.id, B, 'confirm_paid')

    // 8. A finishes both shared rides.
    for (const id of [group.id, classic.id]) for (const e of ['arrive', 'board', 'drop_off', 'confirm_paid']) await step(id, A, e)

    // 9. Nobody takes the remaining rides for 5 minutes: the sweep expires them and tells the passenger.
    const p5Sock = await l.connect(p5.token)
    const p5Updates = collect<Ev>(p5Sock, 'ride:updated')
    const p5Notes = collect<Ev>(p5Sock, 'notification')
    deps.clock.at = new Date(deps.clock.at.getTime() + 300_000)
    const swept = await runSweep(deps)
    expect(swept.expired).toBe(2)
    await eventually(() => {
      expect(p5Updates.at(-1)).toMatchObject({ id: third.id, status: 'expired' })
      expect(p5Notes.map((n) => n.kind)).toContain('ride_expired')
    })

    // 10. Earnings are the saved totals of the completed rides, nothing multiplied again.
    const doneFor = async (driverId: string) =>
      (await Booking.find({ driverId, status: 'completed' }).lean()).reduce((n, b) => n + (b.fare as { total: number }).total, 0)
    const aEarned = (await http.get('/v1/driver/earnings').set(await freshAuth(deps, A))).body.total
    expect(aEarned).toBe(await doneFor(A.id))
    expect(aEarned).toBeGreaterThan(0)
    const bEarned = (await http.get('/v1/driver/earnings').set(await freshAuth(deps, B))).body.total
    expect(bEarned).toBe(await doneFor(B.id))
    for (const d of [A, B]) expect((await DriverStateModel.findOne({ driverId: d.id }).lean())!.capacityUsed).toBe(0)
  }, 60_000)
})
