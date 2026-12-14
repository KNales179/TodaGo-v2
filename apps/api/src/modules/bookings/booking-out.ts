// What each side sees of a ride (spec §13): the passenger sees the driver card, the driver sees the passenger.
import type { BookingOut, DriverCardOut, PersonOut, StopOut } from '@todago/contracts'
import { allowedEvents, type Actor } from '@todago/core'
import { DriverProfile, PassengerProfile } from '../accounts/profiles.model.ts'
import type { BookingDoc } from './booking.model.ts'

export type Viewer = 'passenger' | 'driver' | 'admin'

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null)
const ll = (p: number[]) => [p[0]!, p[1]!] as [number, number]

export const toStopOut = (b: BookingDoc) => (s: BookingDoc['stops'][number]): StopOut => ({
  id: s.id,
  bookingId: String(b._id),
  kind: s.kind,
  point: ll(s.point),
  label: s.label,
  doneAt: iso(s.doneAt),
})

/** The shown rating: sum / count to one decimal, or null before the first rating. */
export const shownRating = (r: { sum?: number; count?: number } | null | undefined) => (r?.count ? Math.round((r.sum! / r.count) * 10) / 10 : null)

async function driverCard(b: BookingDoc): Promise<DriverCardOut | null> {
  if (!b.driverId) return null
  const p = await DriverProfile.findOne({ accountId: b.driverId }).lean<{ name: string; phone: string; plate: string; trikeColor: string; rating?: { sum: number; count: number } }>()
  if (!p) return null
  return { id: String(b.driverId), name: p.name, phone: p.phone, plate: p.plate, trikeColor: p.trikeColor, rating: shownRating(p.rating) }
}

async function passengerCard(b: BookingDoc): Promise<PersonOut | null> {
  if (b.bookedFor) return { name: b.bookedFor.name, phone: b.bookedFor.phone }
  if (!b.passengerId) return null
  const p = await PassengerProfile.findOne({ accountId: b.passengerId }).lean()
  return p ? { name: p.name, phone: p.phone } : null
}

export async function bookingOut(b: BookingDoc, viewer: Viewer): Promise<BookingOut> {
  const [driver, passenger] = await Promise.all([viewer === 'driver' ? null : driverCard(b), viewer === 'passenger' ? null : passengerCard(b)])
  return {
    id: String(b._id),
    kind: b.kind,
    status: b.status,
    partySize: b.partySize,
    seats: b.seats,
    pickup: { point: ll(b.pickup.point), label: b.pickup.label },
    dropoff: b.dropoff ? { point: ll(b.dropoff.point), label: b.dropoff.label } : { point: ll(b.pickup.point), label: '' },
    route: b.route.map(ll),
    distanceM: b.distanceM,
    todaId: b.todaId ? String(b.todaId) : null,
    zone: b.zone,
    fare: b.fare,
    faresVersion: b.faresVersion,
    payment: { method: b.payment.method, gcashNumber: b.payment.gcash?.number ?? null, claimedAt: iso(b.payment.claimedAt), confirmedAt: iso(b.payment.confirmedAt) },
    bookedFor: b.bookedFor ? { name: b.bookedFor.name, phone: b.bookedFor.phone } : null,
    stops: b.stops.map(toStopOut(b)),
    requestedAt: b.requestedAt.toISOString(),
    acceptedAt: iso(b.acceptedAt),
    finishedAt: iso(b.finishedAt),
    cancelReason: b.cancelReason,
    meterM: b.meterM,
    driver,
    passenger,
    allowed: allowedEvents(b.status, viewer as Actor),
  }
}
