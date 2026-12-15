// The passenger's demo routes (spec §16): quotes and booking priced on the phone by core, payment, rating, reports.
import { BookBody, QuoteBody, RatingBody, ReportBody, type QuoteOut } from '@todago/contracts'
import { DEFAULT_FARE_CONFIG, matchToda, quoteTrip } from '@todago/core'
import { confirmGcashSoon, simulateDriver } from './sim-driver.ts'
import { DemoError, isFinal, parse, rideOut, type DemoRide, type Route } from './state.ts'
import { newId, TODA_LINES } from './world.ts'

export interface DemoQuote {
  quote: QuoteOut
  used: boolean
  body: QuoteBody
}

const QUOTE_TTL_MS = 600_000
const STATUS = { outside: 422, no_road: 422, no_route: 422, invalid_distance: 400, invalid_party_size: 400 } as const
const rated = new WeakMap<object, Set<string>>()

export const passengerRoutes: Route[] = [
  {
    method: 'POST',
    path: '/v1/quotes',
    status: 201,
    run: (s, _p, body) => {
      const me = s.me.passenger
      if (!me) throw new DemoError(403, 'forbidden')
      const b = parse(QuoteBody, body)
      const d = me.discount
      const discount = d.kind && d.validUntil ? { kind: d.kind, approved: d.status === 'approved', validUntil: new Date(d.validUntil) } : null
      const partySize = b.bookingType === 'GROUP' ? (b.partySize ?? 0) : 1
      const priced = quoteTrip(s.town.pack, b.pickup.point, b.dropoff.point, { bookingType: b.bookingType, partySize, discount, now: new Date(s.now()) }, DEFAULT_FARE_CONFIG)
      if (!priced.ok) throw new DemoError(STATUS[priced.error], priced.error)
      const m = matchToda(b.pickup.point, b.dropoff.point, TODA_LINES)
      const quote: QuoteOut = {
        quoteId: newId(),
        expiresAt: new Date(s.now() + QUOTE_TTL_MS).toISOString(),
        faresVersion: 1,
        todaId: m.todaId,
        zone: m.zone,
        options: priced.options.map((o, index) => ({ index, distanceM: o.route.distanceM, via: o.route.via, coords: o.route.coords, fare: o.quote })),
      }
      s.quotes.set(quote.quoteId, { quote, used: false, body: b })
      return quote
    },
  },
  {
    method: 'POST',
    path: '/v1/bookings',
    status: 201,
    run: (s, _p, body) => {
      const b = parse(BookBody, body)
      const q = s.quotes.get(b.quoteId)
      if (!q) throw new DemoError(404, 'not_found')
      if (Date.parse(q.quote.expiresAt) <= s.now()) throw new DemoError(409, 'quote_expired')
      const option = q.quote.options[b.optionIndex]
      if (!option) throw new DemoError(400, 'validation_failed', { issues: [{ path: 'optionIndex', message: 'The quote has no such option' }] })
      if (b.expectTotal !== undefined && b.expectTotal !== option.fare.total) throw new DemoError(409, 'fare_changed', { quote: q.quote })
      if (q.used) throw new DemoError(409, 'quote_used')
      q.used = true
      if ([...s.rides.values()].some((r) => !isFinal(r.status))) throw new DemoError(409, 'active_ride_exists')
      const me = s.me.passenger!
      const ride: DemoRide = {
        id: newId(),
        kind: q.body.bookingType,
        status: 'requested',
        partySize: q.body.bookingType === 'GROUP' ? (q.body.partySize ?? 1) : 1,
        seats: 0,
        pickup: q.body.pickup,
        dropoff: q.body.dropoff,
        route: option.coords,
        distanceM: option.distanceM,
        todaId: q.quote.todaId,
        zone: q.quote.zone,
        fare: option.fare,
        faresVersion: 1,
        payment: { method: b.payment, gcashNumber: null, claimedAt: null, confirmedAt: null },
        bookedFor: b.bookedFor ?? null,
        stops: [],
        requestedAt: s.iso(),
        acceptedAt: null,
        finishedAt: null,
        cancelReason: null,
        meterM: null,
        driver: null,
        passenger: b.bookedFor ?? { name: me.name, phone: me.phone },
      }
      s.save(ride)
      simulateDriver(s, ride.id)
      return { booking: rideOut(ride, s.role) }
    },
  },
  {
    method: 'POST',
    path: '/v1/bookings/:id/paid',
    run: (s, p) => {
      const r = s.ride(p.id!)
      if (r.payment.method !== 'gcash') throw new DemoError(409, 'not_gcash')
      if (r.status !== 'on_trip' && r.status !== 'awaiting_payment') throw new DemoError(409, 'not_allowed')
      const saved = s.save({ ...r, payment: { ...r.payment, claimedAt: r.payment.claimedAt ?? s.iso() } })
      if (saved.status === 'awaiting_payment' && !r.payment.claimedAt) confirmGcashSoon(s, r.id)
      return { booking: rideOut(saved, s.role) }
    },
  },
  {
    method: 'POST',
    path: '/v1/bookings/:id/rating',
    status: 201,
    run: (s, p, body) => {
      parse(RatingBody, body)
      const r = s.ride(p.id!)
      if (r.status !== 'completed') throw new DemoError(409, 'not_allowed')
      const done = rated.get(s) ?? new Set<string>()
      if (done.has(r.id)) throw new DemoError(409, 'already_rated')
      rated.set(s, done.add(r.id))
      return { ok: true }
    },
  },
  {
    method: 'POST',
    path: '/v1/reports',
    status: 201,
    run: (s, _p, body) => {
      const b = parse(ReportBody, body)
      s.ride(b.bookingId)
      return { report: { id: newId(), bookingId: b.bookingId, kind: b.kind, status: 'open' } }
    },
  },
]
