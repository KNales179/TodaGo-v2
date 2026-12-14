// POST /v1/walkins: a street passenger the driver adds (spec §13). It starts on trip, takes 1 seat, pays cash.
import { WalkInBody } from '@todago/contracts'
import type { LngLat } from '@todago/core'
import mongoose from 'mongoose'
import type { AppDeps } from '../../deps.ts'
import { fail } from '../../lib/errors.ts'
import type { Registry } from '../../lib/rules.ts'
import { Booking, type BookingDoc } from '../bookings/booking.model.ts'
import { bookingOut } from '../bookings/booking-out.ts'
import { newStopId } from '../bookings/bookings.service.ts'
import { finishTransition } from '../bookings/transition.ts'
import { releaseSeats, reserveSeats } from '../dispatch/seats.ts'
import { assertCanDrive, ensureDriverState } from '../drivers/drivers.service.ts'
import { currentFares } from '../fares/fares.service.ts'
import './meter.ts'

async function startWalkIn(deps: AppDeps, driverId: string, point: LngLat): Promise<BookingDoc> {
  await assertCanDrive(deps, driverId)
  const state = await ensureDriverState(driverId)
  if (!state.online) fail(409, 'offline')
  const id = new mongoose.Types.ObjectId()
  if (!(await reserveSeats(driverId, 1, false, id))) fail(409, 'no_seats')
  const now = deps.now()
  let doc
  try {
    doc = await Booking.create({
      _id: id,
      kind: 'WALK_IN',
      status: 'on_trip',
      driverId,
      partySize: 1,
      seats: 1,
      pickup: { point, label: 'Walk-in pickup' },
      faresVersion: (await currentFares(now)).version,
      payment: { method: 'cash' },
      stops: [{ id: newStopId(), kind: 'pickup', point, label: 'Walk-in pickup', doneAt: now }],
      requestedAt: now,
      acceptedAt: now,
      meterM: 0,
      meterLastFix: { point, accuracyM: Math.min(state.accuracyM ?? 10, 35), at: now },
    })
  } catch (err) {
    await releaseSeats(driverId, 1, id)
    throw err
  }
  return finishTransition(deps, null, doc.toObject() as unknown as BookingDoc, 'walk_in', { kind: 'driver', id: driverId })
}

export function walkInRoutes(r: Registry, deps: AppDeps): void {
  r.add({
    method: 'post',
    path: '/v1/walkins',
    rule: ['driver'],
    status: 201,
    body: WalkInBody,
    handler: async ({ account, body }) => ({ booking: await bookingOut(await startWalkIn(deps, account!.id, body.point), 'driver') }),
  })
}
