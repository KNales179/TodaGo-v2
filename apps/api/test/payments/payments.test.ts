import { describe, expect, it } from 'vitest'
import { signAccess } from '../../src/lib/tokens.ts'
import { Account } from '../../src/modules/accounts/account.model.ts'
import { DriverProfile } from '../../src/modules/accounts/profiles.model.ts'
import { Booking } from '../../src/modules/bookings/booking.model.ts'
import { Notification } from '../../src/modules/notifications/notification.model.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { lastCode, makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'
import { CENTRE, east } from '../helpers/places.ts'
import { fakeRealtime } from '../helpers/realtime.ts'
import { approvedDriver, book, goOnline } from '../helpers/rides.ts'

useTestDb()

async function world() {
  const t = makeTestApp()
  t.deps.realtime = fakeRealtime()
  const d = await approvedDriver(t.deps, { capacity: 6 })
  await goOnline(t.http, d.auth, east(CENTRE, 100))
  return { t, d }
}
type W = Awaited<ReturnType<typeof world>>
const step = (w: W, id: string, event: string) => w.t.http.post(`/v1/bookings/${id}/progress`).set(w.d.auth).send({ event }).expect(200)

async function ride(w: W, opts: { payment?: 'cash' | 'gcash'; bookingType?: string; partySize?: number } = {}) {
  const p = await seedAccount(w.t.deps, 'passenger')
  const res = await book(w.t.http, p.auth, {
    quote: { bookingType: opts.bookingType ?? 'CLASSIC', ...(opts.partySize ? { partySize: opts.partySize } : {}) },
    book: { payment: opts.payment ?? 'cash' },
  })
  const id = res.body.booking.id as string
  await w.t.http.post(`/v1/bookings/${id}/accept`).set(w.d.auth).expect(200)
  return { p, id }
}
async function complete(w: W, id: string) {
  for (const e of ['arrive', 'board', 'drop_off', 'confirm_paid']) await step(w, id, e)
}

describe("I've paid and confirm", () => {
  it("I've paid is GCash only, needs the ride under way, and doesn't change the status", async () => {
    const w = await world()
    const cash = await ride(w)
    await step(w, cash.id, 'arrive')
    await step(w, cash.id, 'board')
    const notGcash = await w.t.http.post(`/v1/bookings/${cash.id}/paid`).set(cash.p.auth)
    expect(notGcash.status).toBe(409)
    expect(notGcash.body.error).toBe('not_gcash')

    const g = await ride(w, { payment: 'gcash' })
    const early = await w.t.http.post(`/v1/bookings/${g.id}/paid`).set(g.p.auth)
    expect(early.status).toBe(409)
    expect(early.body.error).toBe('not_allowed')
    await step(w, g.id, 'arrive')
    await step(w, g.id, 'board')
    const paid = await w.t.http.post(`/v1/bookings/${g.id}/paid`).set(g.p.auth)
    expect(paid.status).toBe(200)
    expect(paid.body.booking).toMatchObject({ status: 'on_trip', payment: { claimedAt: w.t.deps.now().toISOString(), confirmedAt: null } })
    expect(await Notification.countDocuments({ accountId: w.d.id, kind: 'payment_claimed' })).toBe(1)
    // Tapping again changes nothing and doesn't notify twice.
    await w.t.http.post(`/v1/bookings/${g.id}/paid`).set(g.p.auth).expect(200)
    expect(await Notification.countDocuments({ accountId: w.d.id, kind: 'payment_claimed' })).toBe(1)
    const stranger = await seedAccount(w.t.deps, 'passenger')
    expect((await w.t.http.post(`/v1/bookings/${g.id}/paid`).set(stranger.auth)).status).toBe(404)
  })

  it('confirm_paid completes and stamps confirmedAt', async () => {
    const w = await world()
    const { id } = await ride(w)
    await complete(w, id)
    const b = (await Booking.findById(id).lean())!
    expect(b.status).toBe('completed')
    expect(b.payment!.confirmedAt).toEqual(w.t.deps.now())
  })
})

describe('earnings', () => {
  it('earnings read the saved total, by Lucena day', async () => {
    const w = await world()
    // Monday 16:00 Lucena: a GROUP of 3 and a CLASSIC; one cancelled ride.
    const group = await ride(w, { bookingType: 'GROUP', partySize: 3 })
    const classic = await ride(w)
    const cancelled = await ride(w)
    await w.t.http.post(`/v1/bookings/${cancelled.id}/cancel`).set(cancelled.p.auth).send({ reason: 'no show' }).expect(200)
    await complete(w, group.id)
    await complete(w, classic.id)
    const g = (await Booking.findById(group.id).lean())!.fare!.total
    const c = (await Booking.findById(classic.id).lean())!.fare!.total
    // A ride finished at 00:30 Tuesday Lucena (16:30 UTC Monday) counts on Tuesday.
    w.t.deps.clock.at = new Date('2026-12-14T16:30:00Z')
    w.d.auth.Authorization = `Bearer ${await signAccess(w.t.deps.config, w.d.id, ['driver'], w.t.deps.now())}` // the old token is hours stale
    await goOnline(w.t.http, w.d.auth, east(CENTRE, 100))
    const late = await ride(w)
    await complete(w, late.id)
    const l = (await Booking.findById(late.id).lean())!.fare!.total

    const res = await w.t.http.get('/v1/driver/earnings?from=2026-12-14&to=2026-12-15').set(w.d.auth)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      days: [
        { day: '2026-12-14', rides: 2, total: g + c },
        { day: '2026-12-15', rides: 1, total: l },
      ],
      total: g + c + l,
    })
    expect(g).toBe((await Booking.findById(group.id).lean())!.fare!.perPassenger * 3)
  })

  it('a range over 62 days or backwards is refused', async () => {
    const w = await world()
    expect((await w.t.http.get('/v1/driver/earnings?from=2026-01-01&to=2026-12-15').set(w.d.auth)).status).toBe(400)
    expect((await w.t.http.get('/v1/driver/earnings?from=2026-12-15&to=2026-12-14').set(w.d.auth)).status).toBe(400)
  })
})

describe('changing the GCash number', () => {
  it('needs the emailed code, which works once', async () => {
    const w = await world()
    const before = (await DriverProfile.findOne({ accountId: w.d.id }).lean())!.payout!.gcashNumber
    const req = await w.t.http.post('/v1/me/payout').set(w.d.auth).send({ gcashNumber: '09175550000' })
    expect(req.status).toBe(200)
    expect((await DriverProfile.findOne({ accountId: w.d.id }).lean())!.payout!.gcashNumber).toBe(before)
    const email = (await Account.findById(w.d.id).lean())!.email
    const code = lastCode(w.t.deps.mailer.sent, email)

    const wrong = await w.t.http.post('/v1/me/payout/confirm').set(w.d.auth).send({ code: code === '000000' ? '111111' : '000000' })
    expect(wrong.status).toBe(401)
    expect(wrong.body.error).toBe('bad_code')
    const ok = await w.t.http.post('/v1/me/payout/confirm').set(w.d.auth).send({ code })
    expect(ok.status).toBe(200)
    expect(ok.body.driver.payout).toEqual({ gcashNumber: '+639175550000' })
    const again = await w.t.http.post('/v1/me/payout/confirm').set(w.d.auth).send({ code })
    expect(again.status).toBe(409)
    expect(again.body.error).toBe('nothing_pending')
    // With a new change pending (after the resend cooldown), the old code is spent.
    w.t.deps.clock.at = new Date(w.t.deps.clock.at.getTime() + 61_000)
    await w.t.http.post('/v1/me/payout').set(w.d.auth).send({ gcashNumber: '09175550001' }).expect(200)
    const reused = await w.t.http.post('/v1/me/payout/confirm').set(w.d.auth).send({ code: code === lastCode(w.t.deps.mailer.sent, email) ? '000000' : code })
    expect(reused.status).toBe(401)
  })

  it('a passenger has no payout', async () => {
    const w = await world()
    const p = await seedAccount(w.t.deps, 'passenger')
    expect((await w.t.http.post('/v1/me/payout').set(p.auth).send({ gcashNumber: '09175550000' })).status).toBe(403)
  })
})
