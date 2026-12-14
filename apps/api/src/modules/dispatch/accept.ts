// The first accept wins (spec §13): reserve the seats, then claim the ride; a lost claim gives the seats back.
import { nextStatus } from '@todago/core'
import mongoose from 'mongoose'
import type { AppDeps } from '../../deps.ts'
import { fail } from '../../lib/errors.ts'
import { DriverProfile } from '../accounts/profiles.model.ts'
import { Booking, type BookingDoc } from '../bookings/booking.model.ts'
import { finishTransition } from '../bookings/transition.ts'
import { assertCanDrive, ensureDriverState } from '../drivers/drivers.service.ts'
import { releaseSeats, reserveSeats, seatsFor } from './seats.ts'

const has = (ids: mongoose.Types.ObjectId[], id: string) => ids.some((x) => String(x) === id)

export async function acceptRide(deps: AppDeps, bookingId: string, driverId: string): Promise<BookingDoc> {
  if (!/^[a-f0-9]{24}$/i.test(bookingId)) fail(404, 'not_found')
  const b = await Booking.findById(bookingId).lean<BookingDoc>()
  if (!b) fail(404, 'not_found')
  if (!nextStatus(b.status, 'accept', 'driver').ok || !has(b.offeredTo, driverId) || has(b.skippedBy, driverId)) fail(409, 'offer_gone')
  await assertCanDrive(deps, driverId)
  const state = await ensureDriverState(driverId)
  if (!state.online) fail(409, 'offline')
  const gcash = (await DriverProfile.findOne({ accountId: driverId }, { payout: 1 }).lean())?.payout?.gcashNumber ?? null
  if (b.payment.method === 'gcash' && !gcash) fail(409, 'driver_no_gcash')

  const seats = seatsFor(b.kind, b.partySize, state.capacityTotal)
  if (!(await reserveSeats(driverId, seats, b.kind === 'SOLO', b._id, deps.now()))) fail(409, 'no_seats')
  const after = await Booking.findOneAndUpdate(
    { _id: b._id, status: 'requested', driverId: null },
    // The GCash number is copied now, so a later change can't redirect this ride's payment.
    { $set: { status: 'assigned', driverId, seats, acceptedAt: deps.now(), 'payment.gcash': b.payment.method === 'gcash' ? { number: gcash } : null } },
    { new: true },
  ).lean<BookingDoc>()
  if (!after) {
    await releaseSeats(driverId, seats, b._id, deps.now())
    fail(409, 'offer_gone')
  }
  return finishTransition(deps, b, after, 'accept', { kind: 'driver', id: driverId })
}
