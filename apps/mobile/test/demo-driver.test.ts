// The phone's demo server, driver side (spec §16): simulated passengers, a trike that drives itself, walk-ins.
import type { BookingOut, DriverStateOut, EarningsOut, OfferOut, StopOut } from '@todago/contracts'
import { haversineM, lucenaDay, quoteFare } from '@todago/core'
import { beforeEach, describe, expect, it } from 'vitest'
import type { ManualScheduler } from '../src/lib/demo/clock.ts'
import { DemoServer } from '../src/lib/demo/server.ts'
import { DEMO_TERMINAL } from '../src/lib/demo/world.ts'
import { newClock, town } from './demo-town.ts'

let sched: ManualScheduler
let server: DemoServer
let events: { event: string; data: unknown }[]
beforeEach(() => {
  sched = newClock()
  server = new DemoServer({ role: 'driver', town, sched })
  events = []
  server.on((event, data) => events.push({ event, data }))
})

const call = async <T = any>(method: string, path: string, body?: unknown) => (await server.handle(method, path, body)) as { status: number; body: T }
const offers = () => events.filter((e) => e.event === 'ride:offer').map((e) => e.data as OfferOut)
const openOffers = async () => (await call<{ items: OfferOut[] }>('GET', '/v1/driver/offers')).body.items
const online = () => call('POST', '/v1/driver/online', { online: true })
const progress = (id: string, event: string) => call<{ booking: BookingOut }>('POST', `/v1/bookings/${id}/progress`, { event })

describe('demo server: the driver', () => {
  it('starts offline at the Sampaguita terminal, in its zone', async () => {
    const s = (await call<{ state: DriverStateOut }>('GET', '/v1/driver/state')).body.state
    expect(s).toMatchObject({ online: false, capacityTotal: 4, capacityUsed: 0, zoneTodaId: 'toda-sampaguita' })
    expect(s.point).toEqual(DEMO_TERMINAL)
    const me = await call('GET', '/v1/me')
    expect(me.body.driver).toMatchObject({ name: 'Rico Mendoza', todaId: 'toda-sampaguita' })
  })

  it('gets a request 3 s after going online, another 20 s later, and never more than 2 open', async () => {
    sched.advance(30_000)
    expect(offers()).toHaveLength(0)
    await online()
    sched.advance(3000)
    expect(offers()).toHaveLength(1)
    sched.advance(20_000)
    expect(offers()).toHaveLength(2)
    sched.advance(60_000)
    expect(await openOffers()).toHaveLength(2)
    expect(offers()[0]!.todaId).toBe('toda-sampaguita')
  })

  it('stops requests when offline', async () => {
    await online()
    sched.advance(3000)
    await call('POST', '/v1/driver/online', { online: false })
    sched.advance(120_000)
    expect(offers()).toHaveLength(1)
    expect(await openOffers()).toHaveLength(0)
  })

  it('accepts, drives itself to the pickup, and is paid', async () => {
    await online()
    sched.advance(3000)
    const o = offers()[0]!
    const res = await call<{ booking: BookingOut }>('POST', `/v1/bookings/${o.bookingId}/accept`)
    expect(res.body.booking).toMatchObject({ status: 'assigned', seats: 1 })
    expect(res.body.booking.stops.map((s) => s.kind)).toEqual(['pickup', 'dropoff'])
    const start = server.myPosition()
    sched.advance(10_000)
    expect(haversineM(...server.myPosition(), ...start)).toBeGreaterThan(50)
    // It follows the roads, so it may swing away first; within 10 minutes it is at the pickup.
    for (let t = 0; t < 600 && haversineM(...server.myPosition(), ...o.pickup.point) > 60; t++) sched.advance(1000)
    expect(haversineM(...server.myPosition(), ...o.pickup.point)).toBeLessThan(60)
    const state = (await call<{ state: DriverStateOut }>('GET', '/v1/driver/state')).body.state
    expect(state.capacityUsed).toBe(1)
    await expect(call('POST', '/v1/driver/online', { online: false })).resolves.toMatchObject({ status: 409, body: { error: 'has_active_rides' } })

    for (const e of ['arrive', 'board', 'drop_off', 'confirm_paid']) expect((await progress(o.bookingId, e)).status).toBe(200)
    const done = (await call<{ booking: BookingOut }>('GET', `/v1/bookings/${o.bookingId}`)).body.booking
    expect(done.status).toBe('completed')
    const today = lucenaDay(new Date(sched.now()))
    const earned = (await call<EarningsOut>('GET', `/v1/driver/earnings?from=${today}&to=${today}`)).body
    expect(earned.total).toBeGreaterThanOrEqual(done.fare!.total)
    const week = (await call<EarningsOut>('GET', `/v1/driver/earnings?from=${lucenaDay(new Date(sched.now() - 6 * 86_400_000))}&to=${today}`)).body
    expect(week.days.length).toBeGreaterThan(1)
  })

  it('has a GCash passenger say they paid 2 s after drop-off', async () => {
    await online()
    // Every third request pays by GCash: skip the cash ones until it comes.
    let gcash: OfferOut | undefined
    for (let i = 0; i < 10 && !gcash; i++) {
      sched.advance(i === 0 ? 3000 : 20_000)
      gcash = (await openOffers()).find((o) => o.payment === 'gcash')
      for (const o of await openOffers()) if (o.payment === 'cash') await call('POST', `/v1/bookings/${o.bookingId}/skip`)
    }
    expect(gcash).toBeTruthy()
    await call('POST', `/v1/bookings/${gcash!.bookingId}/accept`)
    for (const e of ['arrive', 'board', 'drop_off']) await progress(gcash!.bookingId, e)
    sched.advance(2000)
    const r = events.filter((e) => e.event === 'ride:updated').map((e) => e.data as BookingOut).at(-1)!
    expect(r.payment.claimedAt).not.toBeNull()
  })

  it('never offers a skipped ride again, and refuses expired or skipped offers', async () => {
    await online()
    sched.advance(3000)
    const first = offers()[0]!
    await call('POST', `/v1/bookings/${first.bookingId}/skip`)
    expect((await openOffers()).some((o) => o.bookingId === first.bookingId)).toBe(false)
    expect((await call('POST', `/v1/bookings/${first.bookingId}/accept`)).body.error).toBe('offer_gone')
    sched.advance(20_000)
    const second = offers().at(-1)!
    sched.advance(5 * 60_000)
    expect(events.some((e) => e.event === 'ride:offer_withdrawn' && (e.data as { bookingId: string }).bookingId === second.bookingId)).toBe(true)
    const late = await call('POST', `/v1/bookings/${second.bookingId}/accept`)
    expect([late.status, late.body.error]).toEqual([409, 'offer_gone'])
    expect(offers().filter((o) => o.bookingId === first.bookingId)).toHaveLength(1)
  })

  it('runs a walk-in meter and prices it on drop-off', async () => {
    await online()
    const w = await call<{ booking: BookingOut }>('POST', '/v1/walkins', { point: server.myPosition() })
    expect(w.status).toBe(201)
    expect(w.body.booking).toMatchObject({ kind: 'WALK_IN', status: 'on_trip' })
    sched.advance(30_000)
    const meter = (await call<{ booking: BookingOut }>('GET', `/v1/bookings/${w.body.booking.id}`)).body.booking.meterM!
    expect(meter).toBeGreaterThan(100)
    const dropped = (await progress(w.body.booking.id, 'drop_off')).body.booking
    expect(dropped.status).toBe('awaiting_payment')
    const q = quoteFare({ bookingType: 'WALK_IN', distanceKm: Math.max(dropped.meterM!, 1) / 1000, now: new Date(sched.now()) })
    expect(q.ok && q.quote.total).toBe(dropped.fare!.total)
  })

  it('puts a reordered stop first', async () => {
    await online()
    sched.advance(3000)
    sched.advance(20_000)
    const [a, b] = offers()
    for (const o of [a!, b!]) expect((await call('POST', `/v1/bookings/${o.bookingId}/accept`)).status).toBe(200)
    const before = (await call<{ items: StopOut[] }>('GET', '/v1/driver/stops')).body.items
    expect(before.every((s) => s.kind === 'pickup')).toBe(true)
    const last = before.at(-1)!
    await call('PUT', '/v1/driver/stops/order', { stopIds: [last.id] })
    expect((await call<{ items: StopOut[] }>('GET', '/v1/driver/stops')).body.items[0]!.id).toBe(last.id)
  })
})
