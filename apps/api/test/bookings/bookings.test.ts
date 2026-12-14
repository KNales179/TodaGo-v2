import { describe, expect, it } from 'vitest'
import { AuditLog } from '../../src/lib/audit.ts'
import { Booking, BookingEvent } from '../../src/modules/bookings/booking.model.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'
import { fakeRealtime } from '../helpers/realtime.ts'
import { approvedDriver, book, quote } from '../helpers/rides.ts'

useTestDb()

async function world(over = {}) {
  const t = makeTestApp(over)
  const rt = fakeRealtime()
  t.deps.realtime = rt
  const p = await seedAccount(t.deps, 'passenger')
  return { t, rt, p }
}
const later = (t: { deps: { clock: { at: Date } } }, ms: number) => (t.deps.clock.at = new Date(t.deps.clock.at.getTime() + ms))

describe('POST /v1/bookings', () => {
  it('book from a quote', async () => {
    const { t, p } = await world()
    const q = await quote(t.http, p.auth)
    const res = await t.http.post('/v1/bookings').set(p.auth).send({ quoteId: q.quoteId, optionIndex: 0, payment: 'gcash', bookedFor: { name: 'Lola Nena', phone: '09171112222' } })
    expect(res.status).toBe(201)
    const b = res.body.booking
    expect(b).toMatchObject({ kind: 'CLASSIC', status: 'requested', partySize: 1, faresVersion: 1, allowed: ['cancel'], driver: null })
    expect(b.fare).toEqual(q.options[0]!.fare)
    expect(b.payment).toEqual({ method: 'gcash', gcashNumber: null, claimedAt: null, confirmedAt: null })
    expect(b.bookedFor).toEqual({ name: 'Lola Nena', phone: '+639171112222' })
    expect(b.stops.map((s: { kind: string }) => s.kind)).toEqual(['pickup', 'dropoff'])
    expect(await BookingEvent.countDocuments({ bookingId: b.id, to: 'requested', event: 'book' })).toBe(1)
  })

  it('the same quote twice books once', async () => {
    const { t, p } = await world()
    const q = await quote(t.http, p.auth)
    const send = () => t.http.post('/v1/bookings').set(p.auth).send({ quoteId: q.quoteId, optionIndex: 0, payment: 'cash' })
    const [a, b] = await Promise.all([send(), send()])
    expect([a.status, b.status].sort()).toEqual([201, 409])
    expect([a.body.error, b.body.error]).toContain('quote_used')
    expect(await Booking.countDocuments()).toBe(1)
  })

  it("someone else's quote → 404; an expired quote → 409 quote_expired", async () => {
    const { t, p } = await world()
    const other = await seedAccount(t.deps, 'passenger')
    const q = await quote(t.http, p.auth)
    const stolen = await t.http.post('/v1/bookings').set(other.auth).send({ quoteId: q.quoteId, optionIndex: 0, payment: 'cash' })
    expect(stolen.status).toBe(404)
    later(t, 600_001)
    const late = await t.http.post('/v1/bookings').set(p.auth).send({ quoteId: q.quoteId, optionIndex: 0, payment: 'cash' })
    expect(late.status).toBe(409)
    expect(late.body.error).toBe('quote_expired')
  })

  it('an option the quote does not have → 400', async () => {
    const { t, p } = await world()
    const q = await quote(t.http, p.auth)
    const res = await t.http.post('/v1/bookings').set(p.auth).send({ quoteId: q.quoteId, optionIndex: 9, payment: 'cash' })
    expect(res.status).toBe(400)
    expect(res.body.error).toBe('validation_failed')
  })

  it('expectTotal mismatch → 409 fare_changed with the quote', async () => {
    const { t, p } = await world()
    const q = await quote(t.http, p.auth)
    const res = await t.http.post('/v1/bookings').set(p.auth).send({ quoteId: q.quoteId, optionIndex: 0, payment: 'cash', expectTotal: q.options[0]!.fare.total + 5 })
    expect(res.status).toBe(409)
    expect(res.body).toMatchObject({ error: 'fare_changed', quote: { quoteId: q.quoteId } })
    const ok = await t.http.post('/v1/bookings').set(p.auth).send({ quoteId: q.quoteId, optionIndex: 0, payment: 'cash', expectTotal: q.options[0]!.fare.total })
    expect(ok.status).toBe(201)
  })

  it('one active ride per passenger, even when two are booked at once', async () => {
    const { t, p } = await world()
    expect((await book(t.http, p.auth)).status).toBe(201)
    const again = await book(t.http, p.auth)
    expect(again.status).toBe(409)
    expect(again.body.error).toBe('active_ride_exists')

    const p2 = await seedAccount(t.deps, 'passenger')
    const [q1, q2] = await Promise.all([quote(t.http, p2.auth), quote(t.http, p2.auth)])
    const send = (quoteId: string) => t.http.post('/v1/bookings').set(p2.auth).send({ quoteId, optionIndex: 0, payment: 'cash' })
    const res = await Promise.all([send(q1.quoteId), send(q2.quoteId)])
    expect(res.map((r) => r.status).sort()).toEqual([201, 409])
    expect(await Booking.countDocuments({ passengerId: p2.id })).toBe(1)
  })

  it('booking is rate limited per account', async () => {
    const { t, p } = await world({ rateLimit: true })
    for (let i = 0; i < 10; i++) {
      const r = await t.http.post('/v1/bookings').set(p.auth).send({ quoteId: '0123456789abcdef01234567', optionIndex: 0, payment: 'cash' })
      expect(r.status).toBe(404)
    }
    const r = await t.http.post('/v1/bookings').set(p.auth).send({ quoteId: '0123456789abcdef01234567', optionIndex: 0, payment: 'cash' })
    expect(r.status).toBe(429)
    const other = await seedAccount(t.deps, 'passenger')
    expect((await t.http.post('/v1/bookings').set(other.auth).send({ quoteId: '0123456789abcdef01234567', optionIndex: 0, payment: 'cash' })).status).toBe(404)
  })
})

describe('reading and cancelling', () => {
  it('reads: active, by id (owner, stranger, admin) and history pages', async () => {
    const { t, p } = await world()
    const stranger = await seedAccount(t.deps, 'passenger')
    const admin = await seedAccount(t.deps, 'admin')
    const ids: string[] = []
    for (let i = 0; i < 22; i++) {
      const b = (await book(t.http, p.auth)).body.booking
      ids.push(b.id)
      if (i < 21) await t.http.post(`/v1/bookings/${b.id}/cancel`).set(p.auth).send({ reason: 'changed my mind' }).expect(200)
    }
    const active = await t.http.get('/v1/bookings/active').set(p.auth)
    expect(active.body.items.map((b: { id: string }) => b.id)).toEqual([ids[21]])
    expect((await t.http.get(`/v1/bookings/${ids[0]}`).set(p.auth)).status).toBe(200)
    expect((await t.http.get(`/v1/bookings/${ids[0]}`).set(stranger.auth)).status).toBe(404)
    expect((await t.http.get(`/v1/bookings/${ids[0]}`).set(admin.auth)).body.booking.allowed).toEqual([])

    const page1 = await t.http.get('/v1/bookings/history').set(p.auth)
    expect(page1.body.items).toHaveLength(20)
    expect(page1.body.items[0].id).toBe(ids[20])
    expect(page1.body.next).toBe(ids[1])
    const page2 = await t.http.get(`/v1/bookings/history?before=${page1.body.next}`).set(p.auth)
    expect(page2.body.items.map((b: { id: string }) => b.id)).toEqual([ids[0]])
    expect(page2.body.next).toBeNull()
  })

  it('cancel needs a reason; cancelled is final; parallel cancels: one wins', async () => {
    const { t, p } = await world()
    const b = (await book(t.http, p.auth)).body.booking
    const none = await t.http.post(`/v1/bookings/${b.id}/cancel`).set(p.auth).send({ reason: '  ' })
    expect(none.status).toBe(400)
    const send = () => t.http.post(`/v1/bookings/${b.id}/cancel`).set(p.auth).send({ reason: 'too slow' })
    const [x, y] = await Promise.all([send(), send()])
    expect([x.status, y.status].sort()).toEqual([200, 409])
    expect([x.body.error, y.body.error].find(Boolean)).toMatch(/^(conflict|not_allowed)$/)
    const again = await send()
    expect(again.status).toBe(409)
    expect(again.body.error).toBe('not_allowed')
    expect(await BookingEvent.countDocuments({ bookingId: b.id })).toBe(2) // book + one cancel
    expect((await Booking.findById(b.id).lean())!.cancelReason).toBe('too slow')
  })

  it('admin cancel is audited and the events replay the ride', async () => {
    const { t, p, rt } = await world()
    const admin = await seedAccount(t.deps, 'admin')
    const d = await approvedDriver(t.deps)
    const b = (await book(t.http, p.auth)).body.booking
    await Booking.updateOne({ _id: b.id }, { status: 'on_trip', driverId: d.id })
    // On trip, only an admin can cancel.
    expect((await t.http.post(`/v1/bookings/${b.id}/cancel`).set(p.auth).send({ reason: 'x' })).body.error).toBe('wrong_actor')
    const res = await t.http.post(`/v1/admin/bookings/${b.id}/cancel`).set(admin.auth).send({ reason: 'Passenger reported unsafe driving' })
    expect(res.status).toBe(200)
    expect(res.body.booking.status).toBe('cancelled')
    expect(await AuditLog.countDocuments({ action: 'booking.cancelled', targetId: b.id })).toBe(1)
    const events = (await t.http.get(`/v1/admin/bookings/${b.id}/events`).set(admin.auth)).body.items
    expect(events.map((e: { from: string | null; to: string }) => `${e.from}>${e.to}`)).toEqual(['null>requested', 'on_trip>cancelled'])
    expect(events[1]).toMatchObject({ event: 'cancel', actorKind: 'admin', actorId: admin.id, reason: 'Passenger reported unsafe driving' })
    // Both sides are told, with their own view.
    expect(rt.to(p.id, 'ride:updated').at(-1)).toMatchObject({ id: b.id, status: 'cancelled', allowed: [] })
    expect(rt.to(d.id, 'ride:updated').at(-1)).toMatchObject({ id: b.id, status: 'cancelled' })
    expect(rt.to(p.id, 'notification').length).toBeGreaterThan(0)
    const list = (await t.http.get('/v1/admin/bookings?status=cancelled').set(admin.auth)).body.items
    expect(list.map((x: { id: string }) => x.id)).toEqual([b.id])
  })
})
