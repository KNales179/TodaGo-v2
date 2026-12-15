// The seeded past (spec §16): a month of rides with their events and ratings, reports, appeals and audit rows.
import { pick, rng, SAMPLE_TODAS, sampleTrips, type SampleTrip } from '@todago/demo'
import type { LoadedPack } from '@todago/core'
import type mongoose from 'mongoose'
import { AuditLog } from '../../lib/audit.ts'
import { DriverProfile } from '../accounts/profiles.model.ts'
import { Booking, BookingEvent } from '../bookings/booking.model.ts'
import { Appeal } from '../moderation/appeal.model.ts'
import { RideRating } from '../moderation/ratings.routes.ts'
import { Report } from '../moderation/report.model.ts'
import { demoId } from './ids.ts'
import { todaIdOf, type SeededPeople } from './seed-people.ts'

type Id = mongoose.Types.ObjectId
const MIN = 60_000
const DAY = 86_400_000
const COMMENTS = ['Mabait si kuya, salamat po!', 'Safe and on time.', 'Malinis ang trike.', null, null]

interface Ride {
  id: Id
  trip: SampleTrip
  passengerId: Id
  driverId: Id
}

const at = (t: Date, plusMin: number) => new Date(t.getTime() + plusMin * MIN)
const seatsOf = (t: SampleTrip) => (t.kind === 'GROUP' ? t.partySize : t.kind === 'SOLO' ? 4 : 1)

function bookingDoc({ id, trip: t, passengerId, driverId }: Ride, gcash: string) {
  const done = t.status === 'completed'
  const accepted = at(t.requestedAt, done ? 1 : 0.5)
  const n = String(id)
  return {
    _id: id,
    kind: t.kind,
    status: t.status,
    passengerId,
    driverId,
    partySize: t.partySize,
    seats: seatsOf(t),
    pickup: t.pickup,
    dropoff: t.dropoff,
    route: t.route,
    distanceM: t.distanceM,
    todaId: todaIdOf(t.todaKey),
    zone: 'INTODA',
    fare: t.fare,
    faresVersion: 1,
    payment: {
      method: t.payment,
      gcash: t.payment === 'gcash' ? { number: gcash } : null,
      claimedAt: done && t.payment === 'gcash' ? at(t.finishedAt, -0.5) : null,
      confirmedAt: done ? t.finishedAt : null,
    },
    stops: [
      { id: `${n}-p`, kind: 'pickup', point: t.pickup.point, label: t.pickup.label, doneAt: done ? at(t.requestedAt, 4) : null },
      { id: `${n}-d`, kind: 'dropoff', point: t.dropoff.point, label: t.dropoff.label, doneAt: done ? at(t.finishedAt, -1) : null },
    ],
    offeredTo: [driverId],
    requestedAt: t.requestedAt,
    acceptedAt: accepted,
    finishedAt: t.finishedAt,
    cancelReason: done ? null : 'Changed my plans',
  }
}

function eventDocs({ id, trip: t, passengerId, driverId }: Ride) {
  const ev = (from: string | null, to: string, event: string, actorKind: string, actorId: Id, when: Date, reason: string | null = null) => ({
    bookingId: id,
    from,
    to,
    event,
    actorKind,
    actorId,
    reason,
    at: when,
  })
  const book = ev(null, 'requested', 'book', 'passenger', passengerId, t.requestedAt)
  if (t.status === 'cancelled')
    return [book, ev('requested', 'assigned', 'accept', 'driver', driverId, at(t.requestedAt, 0.5)), ev('assigned', 'cancelled', 'cancel', 'passenger', passengerId, t.finishedAt, 'Changed my plans')]
  return [
    book,
    ev('requested', 'assigned', 'accept', 'driver', driverId, at(t.requestedAt, 1)),
    ev('assigned', 'arrived', 'arrive', 'driver', driverId, at(t.requestedAt, 3)),
    ev('arrived', 'on_trip', 'board', 'driver', driverId, at(t.requestedAt, 4)),
    ev('on_trip', 'awaiting_payment', 'drop_off', 'driver', driverId, at(t.finishedAt, -1)),
    ev('awaiting_payment', 'completed', 'confirm_paid', 'driver', driverId, t.finishedAt),
  ]
}

export async function seedHistory(pack: LoadedPack, now: Date, p: SeededPeople, adminId: Id): Promise<void> {
  const r = rng(5)
  const driverFor = (t: SampleTrip) => pick(r, p.driversByToda.get(t.todaKey)!)
  const student = { kind: 'student' as const, approved: true, validUntil: new Date(now.getTime() + 365 * DAY) }
  const rides: Ride[] = []
  let n = 0
  const add = (trip: SampleTrip, passengerId: Id, driverId: Id) => rides.push({ id: demoId(`ride:${n++}`), trip, passengerId, driverId })

  for (const t of sampleTrips(pack, SAMPLE_TODAS, now, { count: 25, seed: 2, discount: student })) add(t, p.passenger, driverFor(t))
  for (const t of sampleTrips(pack, [SAMPLE_TODAS[0]!], now, { count: 25, seed: 3 })) add(t, pick(r, p.passengers), p.driver)
  for (const t of sampleTrips(pack, SAMPLE_TODAS, now, { count: 60, seed: 4 })) add(t, pick(r, p.passengers), driverFor(t))

  const gcash = new Map((await DriverProfile.find({}, { accountId: 1, payout: 1 }).lean()).map((d) => [String(d.accountId), d.payout?.gcashNumber ?? '']))
  await Booking.insertMany(rides.map((x) => bookingDoc(x, gcash.get(String(x.driverId)) ?? '')))
  await BookingEvent.insertMany(rides.flatMap(eventDocs))

  // Ratings on most completed rides, summed onto each driver's profile.
  const ratings = rides
    .filter((x) => x.trip.status === 'completed' && r() < 0.6)
    .map((x) => ({ bookingId: x.id, passengerId: x.passengerId, driverId: x.driverId, stars: pick(r, [5, 5, 5, 4, 4, 3]), comment: pick(r, COMMENTS), at: at(x.trip.finishedAt, 2) }))
  await RideRating.insertMany(ratings)
  const sums = new Map<string, { sum: number; count: number }>()
  for (const x of ratings) {
    const s = sums.get(String(x.driverId)) ?? { sum: 0, count: 0 }
    sums.set(String(x.driverId), { sum: s.sum + x.stars, count: s.count + 1 })
  }
  await DriverProfile.bulkWrite([...sums].map(([id, rating]) => ({ updateOne: { filter: { accountId: id }, update: { $set: { rating } } } })))

  // Three reports on sample rides, one in each open state.
  const done = rides.filter((x) => x.trip.status === 'completed' && x.passengerId !== p.passenger).slice(0, 3)
  const report = (x: Ride, kind: string, status: string, text: string | null, note: string | null) => ({
    bookingId: x.id,
    reporterId: x.passengerId,
    reporterKind: 'passenger',
    againstId: x.driverId,
    kind,
    text,
    status,
    note,
    at: at(x.trip.finishedAt, 30),
    closedAt: status === 'resolved' ? at(x.trip.finishedAt, 24 * 60) : null,
  })
  await Report.insertMany([
    report(done[0]!, 'rude', 'open', 'The driver shouted at me when I asked to stop at the corner.', null),
    report(done[1]!, 'overcharging', 'in_progress', 'He asked for ₱10 more than the app said.', 'Asked the driver for his side.'),
    report(done[2]!, 'lost_item', 'resolved', 'I left my umbrella in the trike.', 'The umbrella was returned at the terminal.'),
  ])

  await Appeal.insertMany([
    {
      accountId: p.suspendedPassenger,
      role: 'passenger',
      type: 'suspend',
      restrictionReason: 'Repeated no-shows on booked rides',
      text: 'I was sick that week and could not cancel in time. It will not happen again.',
      at: new Date(now.getTime() - DAY),
    },
    {
      accountId: p.bannedDriver,
      role: 'driver',
      type: 'ban',
      restrictionReason: 'Unsafe driving reported by several passengers',
      text: 'I have taken a safe driving seminar from our TODA. Please give me another chance.',
      at: new Date(now.getTime() - 2 * DAY),
    },
  ])

  const row = (daysAgo: number, action: string, targetId: Id, details: Record<string, unknown> = {}) => ({
    actorId: adminId,
    action,
    targetType: 'account',
    targetId: String(targetId),
    details,
    at: new Date(now.getTime() - daysAgo * DAY),
  })
  await AuditLog.insertMany([
    row(20, 'driver.approved', p.driver),
    row(20, 'driver.approved', p.president),
    row(15, 'discount.approved', p.passenger),
    row(3, 'account.banned', p.bannedDriver, { reason: 'Unsafe driving reported by several passengers' }),
    row(2, 'account.suspended', p.suspendedPassenger, { reason: 'Repeated no-shows on booked rides' }),
  ])
}
