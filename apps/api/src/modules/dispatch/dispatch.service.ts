// Who is offered a ride (spec §5, §13): core offerTargets on the server's own view of nearby drivers.
import type { OfferOut } from '@todago/contracts'
import { DISPATCH, distM, offerPhase, offerTargets, scheduleAllows, type DriverState, type LngLat, type RideRequest } from '@todago/core'
import mongoose from 'mongoose'
import type { AppDeps } from '../../deps.ts'
import { Account } from '../accounts/account.model.ts'
import { DriverProfile } from '../accounts/profiles.model.ts'
import { Booking, SEATED_STATUSES, type BookingDoc } from '../bookings/booking.model.ts'
import { onBooked } from '../bookings/bookings.service.ts'
import { afterTransition } from '../bookings/transition.ts'
import { DriverStateModel, type DriverStateDoc } from '../drivers/driver-state.model.ts'
import { pushOnly } from '../notifications/notify.ts'
import { currentSchedule } from '../schedule/schedule.model.ts'
import { releaseSeats, seatsFor } from './seats.ts'

const ll = (p: number[]) => [p[0]!, p[1]!] as LngLat

/** The next drop-off a driver heads to, for the heading check: the nearest open drop-off of their seated rides. */
export let nextDropoffFor = async (driverId: string, pos: LngLat): Promise<LngLat | null> => {
  const rides = await Booking.find({ driverId, status: { $in: SEATED_STATUSES } }, { stops: 1 }).lean<Pick<BookingDoc, 'stops'>[]>()
  const open = rides.flatMap((r) => r.stops.filter((s) => s.kind === 'dropoff' && !s.doneAt).map((s) => ll(s.point)))
  return open.sort((a, b) => distM(pos, a) - distM(pos, b))[0] ?? null
}
/** Lets stops.ts plug in the driver's own stop order. */
export const setNextDropoff = (fn: typeof nextDropoffFor) => void (nextDropoffFor = fn)

interface Candidate {
  state: DriverState
  gcash: boolean
  color: string
}

/** Online drivers within 3 km of the point, as core DriverStates, with what the API filters on. */
export async function nearbyDrivers(point: LngLat, now: Date): Promise<Candidate[]> {
  const states = await DriverStateModel.find({
    online: true,
    location: { $near: { $geometry: { type: 'Point', coordinates: point }, $maxDistance: DISPATCH.NEAR_PICKUP_M } },
  }).lean<DriverStateDoc[]>()
  if (!states.length) return []
  const ids = states.map((s) => s.driverId)
  const [profiles, accounts] = await Promise.all([
    DriverProfile.find({ accountId: { $in: ids } }, { accountId: 1, trikeColor: 1, payout: 1, 'verification.status': 1 }).lean(),
    Account.find({ _id: { $in: ids } }, { status: 1, suspendedUntil: 1 }).lean(),
  ])
  const prof = new Map(profiles.map((p) => [String(p.accountId), p]))
  const acc = new Map(accounts.map((a) => [String(a._id), a]))
  const out: Candidate[] = []
  for (const s of states) {
    const id = String(s.driverId)
    const p = prof.get(id)
    const a = acc.get(id)
    if (!p || !a || !s.location?.coordinates || !s.lastSeenAt) continue
    const pos = ll(s.location.coordinates)
    const restricted = a.status === 'banned' || (a.status === 'suspended' && (!a.suspendedUntil || a.suspendedUntil.getTime() > now.getTime()))
    out.push({
      state: {
        id,
        online: s.online && p.verification?.status === 'approved',
        banned: restricted,
        lastSeenAt: s.lastSeenAt,
        pos,
        capacityTotal: s.capacityTotal,
        capacityUsed: s.capacityUsed,
        lockedSolo: !!s.soloBookingId,
        zoneTodaId: s.zoneTodaId ? String(s.zoneTodaId) : null,
        nextDropoff: s.capacityUsed > 0 ? await nextDropoffFor(id, pos) : null,
      },
      gcash: !!p.payout?.gcashNumber,
      color: p.trikeColor,
    })
  }
  return out
}

export const rideRequest = (b: BookingDoc): RideRequest => ({
  bookingType: b.kind,
  partySize: b.partySize,
  pickup: ll(b.pickup.point),
  dest: ll((b.dropoff ?? b.pickup).point),
  todaId: b.todaId ? String(b.todaId) : null,
  zone: b.zone,
  requestedAt: b.requestedAt,
})

export function offerOut(b: BookingDoc, capacityTotal: number): OfferOut {
  return {
    bookingId: String(b._id),
    kind: b.kind,
    partySize: b.partySize,
    seats: seatsFor(b.kind, b.partySize, capacityTotal),
    pickup: { point: ll(b.pickup.point), label: b.pickup.label },
    dropoff: { point: ll((b.dropoff ?? b.pickup).point), label: (b.dropoff ?? b.pickup).label },
    distanceM: b.distanceM,
    fareTotal: b.fare?.total ?? 0,
    payment: b.payment.method,
    todaId: b.todaId ? String(b.todaId) : null,
    zone: b.zone,
    expiresAt: new Date(b.requestedAt.getTime() + DISPATCH.EXPIRE_MS).toISOString(),
  }
}

/** Offers a requested ride to every new target. Each driver is added with its own conditional update, so a ride is offered to a driver once even when two sweeps overlap. */
export async function offerRide(deps: AppDeps, b: BookingDoc): Promise<string[]> {
  const now = deps.now()
  if (b.status !== 'requested' || offerPhase(rideRequest(b), now) === 'expire') return []
  const skip = new Set([...b.offeredTo, ...b.skippedBy].map(String))
  const schedule = await currentSchedule()
  const pool = (await nearbyDrivers(ll(b.pickup.point), now)).filter(
    (c) => !skip.has(c.state.id) && scheduleAllows(schedule, c.color, now) && (b.payment.method !== 'gcash' || c.gcash),
  )
  const targets = offerTargets(rideRequest(b), pool.map((c) => c.state), now)
  const offered: string[] = []
  for (const d of targets) {
    const id = new mongoose.Types.ObjectId(d.id)
    const res = await Booking.updateOne({ _id: b._id, status: 'requested', offeredTo: { $ne: id }, skippedBy: { $ne: id } }, { $push: { offeredTo: id } })
    if (!res.modifiedCount) continue
    offered.push(d.id)
    deps.realtime?.emitToAccount(d.id, 'ride:offer', offerOut(b, d.capacityTotal))
    await pushOnly(deps, d.id, { title: 'New ride', body: `${b.pickup.label} → ${(b.dropoff ?? b.pickup).label}`, data: { kind: 'ride_offer', bookingId: String(b._id) } })
  }
  return offered
}

// A new booking is offered at once.
onBooked.push(async (deps, b) => void (await offerRide(deps, b)))

afterTransition.push(async (deps, before, after) => {
  // Leaving `requested`: every other offered driver's card goes away.
  if (before?.status === 'requested' && after.status !== 'requested') {
    for (const id of after.offeredTo.map(String)) if (id !== String(after.driverId)) deps.realtime?.emitToAccount(id, 'ride:offer_withdrawn', { bookingId: String(after._id) })
  }
  // Leaving a seated status (drop-off, or a cancel after accept): the seats come back once, since only one transition wins.
  const wasSeated = !!before && SEATED_STATUSES.includes(before.status)
  if (wasSeated && !SEATED_STATUSES.includes(after.status) && after.driverId && after.seats > 0) await releaseSeats(String(after.driverId), after.seats, after._id, deps.now())
})
