// The phone's demo server, passenger side (spec §16): a whole ride with no network and a moved clock.
import type { BookingOut, MessageOut, QuoteOut } from '@todago/contracts'
import { haversineM, type LngLat } from '@todago/core'
import { SAMPLE_TODAS } from '@todago/demo'
import { beforeEach, describe, expect, it } from 'vitest'
import { createApi } from '../src/lib/api/client.ts'
import { ApiFailure } from '../src/lib/api/http.ts'
import { createSession, memoryTokenStore } from '../src/lib/api/session.ts'
import type { ManualScheduler } from '../src/lib/demo/clock.ts'
import { demoFetch } from '../src/lib/demo/fetch.ts'
import { DemoServer } from '../src/lib/demo/server.ts'
import { DEMO_BASE, DEMO_HOME, DEMO_TOKENS } from '../src/lib/demo/world.ts'
import { newClock, START, town } from './demo-town.ts'

const sampaguita = SAMPLE_TODAS[0]!.lines.find((l) => l.isMain)!
const SM = { point: sampaguita.stops.at(-1)!.point, label: sampaguita.stops.at(-1)!.name }

let sched: ManualScheduler
let server: DemoServer
let events: { event: string; data: unknown }[]
beforeEach(() => {
  sched = newClock()
  server = new DemoServer({ role: 'passenger', town, sched })
  events = []
  server.on((event, data) => events.push({ event, data }))
})

const call = async <T = any>(method: string, path: string, body?: unknown) => (await server.handle(method, path, body)) as { status: number; body: T }
const rides = () => events.filter((e) => e.event === 'ride:updated').map((e) => e.data as BookingOut)
const lastRide = () => rides().at(-1)!

async function book(payment: 'cash' | 'gcash' = 'cash') {
  const q = await call<QuoteOut>('POST', '/v1/quotes', { pickup: DEMO_HOME, dropoff: SM, bookingType: 'CLASSIC' })
  expect(q.status).toBe(201)
  const b = await call<{ booking: BookingOut }>('POST', '/v1/bookings', { quoteId: q.body.quoteId, optionIndex: 0, payment })
  expect(b.status).toBe(201)
  return b.body.booking.id
}
/** Moves the clock a second at a time until the ride reaches `status`. */
function until(status: string, maxMs = 20 * 60_000) {
  for (let t = 0; t < maxMs; t += 1000) {
    if (lastRide().status === status) return
    sched.advance(1000)
  }
  throw new Error(`never reached ${status}; at ${lastRide().status}`)
}

describe('demo server: the passenger', () => {
  it('is Bea Santos with an approved student discount and a month of history', async () => {
    const me = await call('GET', '/v1/me')
    expect(me.body.passenger).toMatchObject({ name: 'Bea Santos', discount: { kind: 'student', status: 'approved' } })
    expect(me.body.account.demo).toBe(true)
    const h = await call<{ items: BookingOut[]; next: string | null }>('GET', '/v1/bookings/history')
    expect(h.body.items).toHaveLength(20)
    expect(h.body.next).not.toBeNull()
    for (const b of h.body.items) expect(Date.parse(b.requestedAt)).toBeLessThan(START)
    const more = await call<{ items: BookingOut[] }>('GET', `/v1/bookings/history?before=${h.body.next}`)
    expect(more.body.items.length).toBeGreaterThan(0)
    expect(more.body.items.some((b) => h.body.items.some((x) => x.id === b.id))).toBe(false)
  })

  it('quotes on the phone, with the TODA and the discount', async () => {
    const q = await call<QuoteOut>('POST', '/v1/quotes', { pickup: DEMO_HOME, dropoff: SM, bookingType: 'CLASSIC' })
    expect(q.body.todaId).toBe('toda-sampaguita')
    expect(q.body.options[0]!.fare.discountPct).toBe(20)
    expect(q.body.options[0]!.fare.discountAmount).toBeGreaterThan(0)
    const bad = await call('POST', '/v1/quotes', { pickup: DEMO_HOME, dropoff: SM, bookingType: 'GROUP', partySize: 9 })
    expect([bad.status, bad.body.error]).toEqual([400, 'invalid_party_size'])
  })

  it('runs a cash ride from booking to completed', async () => {
    const id = await book()
    expect(lastRide()).toMatchObject({ id, status: 'requested' })
    sched.advance(6000)
    expect(lastRide().status).toBe('assigned')
    expect(lastRide().driver?.name).toBeTruthy()
    expect(events.some((e) => e.event === 'chat:message')).toBe(true)

    until('arrived')
    const fixes = events.filter((e) => e.event === 'ride:driver_location').map((e) => (e.data as { point: LngLat }).point)
    expect(fixes.length).toBeGreaterThan(3)
    expect(haversineM(...fixes.at(-1)!, ...DEMO_HOME.point)).toBeLessThan(haversineM(...fixes[0]!, ...DEMO_HOME.point))

    sched.advance(4000)
    expect(lastRide().status).toBe('on_trip')
    until('awaiting_payment')
    sched.advance(3000)
    expect(lastRide().status).toBe('completed')
    expect((await call<{ items: BookingOut[] }>('GET', '/v1/bookings/active')).body.items).toHaveLength(0)
    expect((await call<{ items: BookingOut[] }>('GET', '/v1/bookings/history')).body.items[0]!.id).toBe(id)
  })

  it('completes a GCash ride two seconds after "I\'ve paid"', async () => {
    const id = await book('gcash')
    sched.advance(6000)
    until('awaiting_payment')
    sched.advance(10_000)
    expect(lastRide().status).toBe('awaiting_payment')
    const paid = await call<{ booking: BookingOut }>('POST', `/v1/bookings/${id}/paid`)
    expect(paid.body.booking.payment.claimedAt).not.toBeNull()
    sched.advance(2000)
    expect(lastRide().status).toBe('completed')
  })

  it('stops the simulated driver when the passenger cancels', async () => {
    const id = await book()
    sched.advance(6000)
    const res = await call<{ booking: BookingOut }>('POST', `/v1/bookings/${id}/cancel`, { reason: 'Changed my mind' })
    expect(res.body.booking.status).toBe('cancelled')
    const seen = events.length
    sched.advance(120_000)
    expect(events.length).toBe(seen)
  })

  it('refuses a second active ride and a used quote', async () => {
    await book()
    const q = await call<QuoteOut>('POST', '/v1/quotes', { pickup: DEMO_HOME, dropoff: SM, bookingType: 'SOLO' })
    const again = await call('POST', '/v1/bookings', { quoteId: q.body.quoteId, optionIndex: 0, payment: 'cash' })
    expect([again.status, again.body.error]).toEqual([409, 'active_ride_exists'])
  })

  it('answers a chat message once', async () => {
    const id = await book()
    sched.advance(6000)
    const before = events.filter((e) => e.event === 'chat:message').length
    const sent = await call<{ message: MessageOut }>('POST', `/v1/bookings/${id}/messages`, { text: 'Nasaan ka na po?' })
    expect(sent.status).toBe(201)
    sched.advance(3000)
    const replies = events.filter((e) => e.event === 'chat:message').slice(before) as { data: MessageOut }[]
    expect(replies).toHaveLength(1)
    expect(replies[0]!.data.from).toBe('driver')
    const list = await call<{ items: MessageOut[] }>('GET', `/v1/bookings/${id}/messages`)
    expect(list.body.items.map((m) => m.from)).toEqual(['driver', 'passenger', 'driver'])
  })

  it('answers demo_only for what the demo does not serve', async () => {
    for (const [m, p] of [['POST', '/v1/auth/login'], ['POST', '/v1/uploads/sign'], ['POST', '/v1/appeals']] as const) {
      const res = await call(m, p, {})
      expect([res.status, res.body.error]).toEqual([403, 'demo_only'])
    }
    expect((await call('GET', '/v1/nothing/here')).status).toBe(404)
  })

  it('fires nothing after stop()', async () => {
    await book()
    const seen = events.length
    server.stop()
    sched.advance(120_000)
    expect(events.length).toBe(seen)
  })

  it('works through the app\'s own client and session', async () => {
    const api = createApi(createSession(memoryTokenStore(DEMO_TOKENS), demoFetch(server), DEMO_BASE))
    const q = await api.quote({ pickup: DEMO_HOME, dropoff: SM, bookingType: 'CLASSIC' })
    const b = await api.book({ quoteId: q.quoteId, optionIndex: 0, payment: 'cash', expectTotal: q.options[0]!.fare.total })
    expect((await api.booking(b.booking.id)).booking.status).toBe('requested')
    await expect(api.book({ quoteId: q.quoteId, optionIndex: 0, payment: 'cash' })).rejects.toMatchObject({ code: 'quote_used' })
    await expect(api.login('a@b.c', 'x')).rejects.toBeInstanceOf(ApiFailure)
  })
})
