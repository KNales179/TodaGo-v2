// The driver demo's simulated passengers (spec §16): while online with free seats and fewer than 2 open offers, a
// request arrives 3 s after going online and then every 20 s, between two places on the driver's TODA lines.
import type { OfferOut } from '@todago/contracts'
import { quoteTrip } from '@todago/core'
import { linePlaces, PHONE, rng } from '@todago/demo'
import type { DemoServer } from './server.ts'
import { seatsOf } from './sim-driver.ts'
import type { DemoRide } from './state.ts'
import { HOME_TODA, newId, passengerCard, todaIdOf } from './world.ts'

const OFFER_MS = 5 * 60_000

export const freeSeats = (s: DemoServer) => 4 - usedSeats(s)
export function usedSeats(s: DemoServer): number {
  let n = 0
  for (const r of s.rides.values()) if (r.status === 'assigned' || r.status === 'arrived' || r.status === 'on_trip') n += r.seats
  return n
}

export function openOffers(s: DemoServer): OfferOut[] {
  return [...s.driver.offers.values()].filter((o) => Date.parse(o.expiresAt) > s.now())
}

export function startRequests(s: DemoServer): void {
  s.later('requests', PHONE.FIRST_REQUEST_MS, () => {
    request(s)
    s.every('requests', PHONE.REQUEST_EVERY_MS, () => request(s))
  })
}
export const stopRequests = (s: DemoServer) => s.stopTimers('requests')

/** One simulated passenger asks for a ride; the n-th request decides its kind and payment, so tests are steady. */
function request(s: DemoServer): void {
  if (!s.driver.online || openOffers(s).length >= PHONE.MAX_OPEN_OFFERS || freeSeats(s) < 1) return
  const n = s.driver.requested++
  const r = rng(1000 + n)
  const line = HOME_TODA.lines[Math.floor(r() * HOME_TODA.lines.length)]!
  const places = linePlaces(line)
  const i = Math.floor(r() * (places.length - 1))
  const j = i + 1 + Math.floor(r() * (places.length - 1 - i))
  const [from, to] = r() < 0.5 ? [places[i]!, places[j]!] : [places[j]!, places[i]!]
  const kind = n % 7 === 6 && freeSeats(s) === 4 ? 'SOLO' : n % 5 === 3 ? 'GROUP' : 'CLASSIC'
  const partySize = kind === 'GROUP' ? 2 : 1
  const payment = n % 3 === 2 ? 'gcash' : 'cash'
  const priced = quoteTrip(s.town.pack, from.point, to.point, { bookingType: kind, partySize, now: new Date(s.now()) })
  if (!priced.ok) return
  const best = priced.options[0]!
  const ride: DemoRide = {
    id: newId(),
    kind,
    status: 'requested',
    partySize,
    seats: 0,
    pickup: from,
    dropoff: to,
    route: best.route.coords,
    distanceM: best.route.distanceM,
    todaId: todaIdOf(HOME_TODA.key),
    zone: 'INTODA',
    fare: best.quote,
    faresVersion: 1,
    payment: { method: payment, gcashNumber: null, claimedAt: null, confirmedAt: null },
    bookedFor: null,
    stops: [],
    requestedAt: s.iso(),
    acceptedAt: null,
    finishedAt: null,
    cancelReason: null,
    meterM: null,
    driver: null,
    passenger: passengerCard(n),
  }
  const offer: OfferOut = {
    bookingId: ride.id,
    kind,
    partySize,
    seats: seatsOf(ride),
    pickup: from,
    dropoff: to,
    distanceM: ride.distanceM,
    fareTotal: ride.fare!.total,
    payment,
    todaId: ride.todaId,
    zone: 'INTODA',
    expiresAt: new Date(s.now() + OFFER_MS).toISOString(),
  }
  s.driver.requests.set(ride.id, ride)
  s.driver.offers.set(ride.id, offer)
  s.emit('ride:offer', offer)
  // Nobody took it in 5 minutes: the request ends and the card goes away.
  s.later(`offer:${ride.id}`, OFFER_MS, () => withdraw(s, ride.id))
}

export function withdraw(s: DemoServer, id: string): void {
  s.driver.requests.delete(id)
  if (s.driver.offers.delete(id)) s.emit('ride:offer_withdrawn', { bookingId: id })
}
