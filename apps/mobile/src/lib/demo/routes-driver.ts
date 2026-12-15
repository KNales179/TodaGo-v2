// The driver's demo routes (spec §16): online, offers, accept and skip, stops, progress, walk-ins and earnings.
// The demo drives the driver's trike itself, to the next open stop or along the main line for a walk-in.
import { FixBody, OnlineBody, ProgressBody, StopOrderBody, WalkInBody, type DriverStateOut, type OfferOut, type StopOut } from '@todago/contracts'
import { driverZone, haversineM, legRoute, lucenaDay, quoteFare, type LngLat } from '@todago/core'
import { PHONE } from '@todago/demo'
import type { DemoServer } from './server.ts'
import { drive, seatsOf, stopsFor } from './sim-driver.ts'
import { freeSeats, openOffers, startRequests, stopRequests, usedSeats, withdraw } from './sim-passengers.ts'
import { DemoError, isFinal, parse, rideOut, type DemoRide, type Route } from './state.ts'
import { HOME_TODA, newId, TODA_LINES } from './world.ts'

export interface DriverSide {
  online: boolean
  offers: Map<string, OfferOut>
  /** Requests from simulated passengers, until this driver accepts them. */
  requests: Map<string, DemoRide>
  skipped: Set<string>
  stopOrder: string[]
  requested: number
}
export const newDriverSide = (): DriverSide => ({ online: false, offers: new Map(), requests: new Map(), skipped: new Set(), stopOrder: [], requested: 0 })

const SEATED = new Set(['assigned', 'arrived', 'on_trip'])
const active = (s: DemoServer) => [...s.rides.values()].filter((r) => !isFinal(r.status))

function stateOut(s: DemoServer): DriverStateOut {
  const solo = active(s).find((r) => r.kind === 'SOLO' && SEATED.has(r.status))
  return {
    online: s.driver.online,
    lastSeenAt: s.driver.online ? s.iso() : null,
    point: s.position,
    zoneTodaId: driverZone(s.position, TODA_LINES),
    capacityTotal: 4,
    capacityUsed: usedSeats(s),
    soloBookingId: solo?.id ?? null,
  }
}

/** Open stops: the driver's own order first, then nearest first; a drop-off only once its pickup is done. */
function openStops(s: DemoServer): StopOut[] {
  const stops = active(s).flatMap((r) => r.stops.filter((x) => !x.doneAt && (x.kind === 'pickup' || r.stops.some((p) => p.kind === 'pickup' && p.doneAt))))
  const rank = (x: StopOut) => {
    const i = s.driver.stopOrder.indexOf(x.id)
    return i >= 0 ? i : Infinity
  }
  return stops.sort((a, b) => rank(a) - rank(b) || haversineM(...s.position, ...a.point) - haversineM(...s.position, ...b.point))
}

/** Sends the trike toward the next open stop (or keeps it where it is). */
export function driveOn(s: DemoServer): void {
  s.stopTimers('me')
  const next = openStops(s)[0]
  if (!next) return
  drive(s, 'me', legRoute(s.town.pack, s.position, next.point).coords, (p) => (s.position = p), () => undefined)
}

export function afterCancel(s: DemoServer, _r: DemoRide): void {
  if (s.role === 'driver') driveOn(s)
}

/** A walk-in rides along the TODA's main line, so the meter runs. */
function meterAlongLine(s: DemoServer, id: string): void {
  s.stopTimers('me')
  const main = HOME_TODA.lines.find((l) => l.isMain)!
  const far = [main.path[0]!, main.path.at(-1)!].sort((a, b) => haversineM(...s.position, ...b) - haversineM(...s.position, ...a))[0]!
  let last: LngLat = s.position
  drive(s, 'me', legRoute(s.town.pack, s.position, far).coords, (p) => {
    const r = s.rides.get(id)
    if (r?.status === 'on_trip') s.rides.set(id, { ...r, meterM: (r.meterM ?? 0) + haversineM(...last, ...p) })
    last = p
    s.position = p
  }, () => undefined)
}

function earnings(s: DemoServer, from: string, to: string) {
  const byDay = new Map<string, { rides: number; total: number }>()
  for (const r of s.rides.values()) {
    if (r.status !== 'completed' || !r.finishedAt) continue
    const day = lucenaDay(new Date(r.finishedAt))
    if (day < from || day > to) continue
    const cur = byDay.get(day) ?? { rides: 0, total: 0 }
    byDay.set(day, { rides: cur.rides + 1, total: cur.total + (r.fare?.total ?? 0) })
  }
  const days = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, v]) => ({ day, ...v }))
  return { days, total: days.reduce((n, d) => n + d.total, 0) }
}

const mustDrive = (s: DemoServer) => {
  if (s.role !== 'driver') throw new DemoError(403, 'forbidden')
}

export const driverRoutes: Route[] = [
  { method: 'GET', path: '/v1/driver/state', run: (s) => (mustDrive(s), { state: stateOut(s) }) },
  {
    method: 'POST',
    path: '/v1/driver/online',
    run: (s, _p, body) => {
      mustDrive(s)
      const { online } = parse(OnlineBody, body)
      if (!online && active(s).length) throw new DemoError(409, 'has_active_rides')
      if (online && !s.driver.online) startRequests(s)
      if (!online) {
        stopRequests(s)
        for (const id of [...s.driver.offers.keys()]) withdraw(s, id)
      }
      s.driver.online = online
      return { state: stateOut(s) }
    },
  },
  // The demo moves the trike itself; fixes from the phone are accepted and ignored.
  { method: 'POST', path: '/v1/driver/location', run: (_s, _p, body) => (parse(FixBody, body), { accepted: true }) },
  { method: 'GET', path: '/v1/driver/offers', run: (s) => ({ items: s.driver.online ? openOffers(s) : [] }) },
  {
    method: 'POST',
    path: '/v1/bookings/:id/accept',
    run: (s, p) => {
      mustDrive(s)
      const id = p.id!
      const req = s.driver.requests.get(id)
      const offer = s.driver.offers.get(id)
      if (!req || !offer || s.driver.skipped.has(id) || Date.parse(offer.expiresAt) <= s.now()) throw new DemoError(409, 'offer_gone')
      if (!s.driver.online) throw new DemoError(409, 'offline')
      const seats = seatsOf(req)
      if (freeSeats(s) < seats || (req.kind === 'SOLO' && usedSeats(s) > 0) || active(s).some((r) => r.kind === 'SOLO' && SEATED.has(r.status))) throw new DemoError(409, 'no_seats')
      const me = s.me.driver!
      s.driver.requests.delete(id)
      s.driver.offers.delete(id)
      s.stopTimers(`offer:${id}`)
      s.rides.set(id, req)
      const r = s.move(id, 'accept', 'driver', undefined, {
        seats,
        acceptedAt: s.iso(),
        stops: stopsFor(req),
        driver: { id: s.me.account.id, name: me.name, phone: me.phone, plate: me.plate, trikeColor: me.trikeColor, rating: 4.9 },
        payment: { ...req.payment, gcashNumber: req.payment.method === 'gcash' ? me.payout.gcashNumber : null },
      })
      driveOn(s)
      return { booking: rideOut(r, 'driver') }
    },
  },
  {
    method: 'POST',
    path: '/v1/bookings/:id/skip',
    run: (s, p) => {
      s.driver.skipped.add(p.id!)
      s.driver.offers.delete(p.id!)
      return { ok: true }
    },
  },
  { method: 'GET', path: '/v1/driver/stops', run: (s) => ({ items: openStops(s) }) },
  {
    method: 'PUT',
    path: '/v1/driver/stops/order',
    run: (s, _p, body) => {
      const known = new Set(openStops(s).map((x) => x.id))
      s.driver.stopOrder = parse(StopOrderBody, body).stopIds.filter((x) => known.has(x))
      driveOn(s)
      return { ok: true }
    },
  },
  {
    method: 'POST',
    path: '/v1/bookings/:id/progress',
    run: (s, p, body) => {
      mustDrive(s)
      const { event } = parse(ProgressBody, body)
      const before = s.ride(p.id!)
      let extra: Partial<DemoRide> = {}
      if (event === 'drop_off' && before.kind === 'WALK_IN') {
        const q = quoteFare({ bookingType: 'WALK_IN', distanceKm: Math.max(before.meterM ?? 0, 1) / 1000, now: new Date(s.now()) })
        if (q.ok) extra = { fare: q.quote, distanceM: Math.round(before.meterM ?? 0) }
      }
      const r = s.move(before.id, event, 'driver', undefined, extra)
      if (event === 'drop_off' && r.payment.method === 'gcash')
        s.later(r.id, PHONE.GCASH_AFTER_MS, () => {
          const cur = s.rides.get(r.id)
          if (cur?.status === 'awaiting_payment') s.save({ ...cur, payment: { ...cur.payment, claimedAt: s.iso() } })
        })
      if (event === 'drop_off' && r.kind === 'WALK_IN') s.stopTimers('me')
      if (r.kind !== 'WALK_IN' || event === 'drop_off') driveOn(s)
      return { booking: rideOut(r, 'driver') }
    },
  },
  {
    method: 'POST',
    path: '/v1/walkins',
    status: 201,
    run: (s, _p, body) => {
      mustDrive(s)
      parse(WalkInBody, body)
      if (!s.driver.online) throw new DemoError(409, 'offline')
      if (freeSeats(s) < 1 || active(s).some((r) => r.kind === 'SOLO' && SEATED.has(r.status))) throw new DemoError(409, 'no_seats')
      const at = s.iso()
      const point = s.position
      const ride: DemoRide = {
        id: newId(),
        kind: 'WALK_IN',
        status: 'on_trip',
        partySize: 1,
        seats: 1,
        pickup: { point, label: 'Walk-in pickup' },
        dropoff: { point, label: '' },
        route: [],
        distanceM: 0,
        todaId: null,
        zone: 'FAR',
        fare: null,
        faresVersion: 1,
        payment: { method: 'cash', gcashNumber: null, claimedAt: null, confirmedAt: null },
        bookedFor: null,
        stops: [{ id: `${newId()}-p`, bookingId: '', kind: 'pickup', point, label: 'Walk-in pickup', doneAt: at }],
        requestedAt: at,
        acceptedAt: at,
        finishedAt: null,
        cancelReason: null,
        meterM: 0,
        driver: null,
        passenger: null,
      }
      ride.stops = ride.stops.map((x) => ({ ...x, bookingId: ride.id }))
      s.save(ride)
      meterAlongLine(s, ride.id)
      return { booking: rideOut(ride, 'driver') }
    },
  },
  {
    method: 'GET',
    path: '/v1/driver/earnings',
    run: (s, _p, _b, q) => {
      const today = lucenaDay(new Date(s.now()))
      return earnings(s, q.get('from') ?? today, q.get('to') ?? today)
    },
  },
]

