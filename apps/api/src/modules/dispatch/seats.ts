// Seats on a trike, changed only by conditional $inc on DriverState (spec §13), so no race can overbook.
import type { BookingType } from '@todago/core'
import type mongoose from 'mongoose'
import type { AppDeps } from '../../deps.ts'
import { Booking, SEATED_STATUSES, type BookingDoc } from '../bookings/booking.model.ts'
import { DriverStateModel } from '../drivers/driver-state.model.ts'

/** Seats a ride takes: CLASSIC and WALK_IN 1, GROUP its party, SOLO the whole trike (core seatsNeeded). */
export function seatsFor(kind: BookingType, partySize: number, capacityTotal: number): number {
  if (kind === 'SOLO') return capacityTotal
  if (kind === 'GROUP') return partySize
  return 1
}

/** Takes `seats` if they fit, the trike isn't locked to a SOLO ride, and (for SOLO) it is empty. True when taken. */
export async function reserveSeats(driverId: string, seats: number, solo: boolean, bookingId: mongoose.Types.ObjectId, at: Date): Promise<boolean> {
  const res = await DriverStateModel.updateOne(
    {
      driverId,
      soloBookingId: null,
      ...(solo ? { capacityUsed: 0 } : {}),
      $expr: { $lte: [{ $add: ['$capacityUsed', seats] }, '$capacityTotal'] },
    },
    { $inc: { capacityUsed: seats }, $set: { seatsChangedAt: at, ...(solo ? { soloBookingId: bookingId } : {}) } },
  )
  return res.modifiedCount === 1
}

export async function releaseSeats(driverId: string, seats: number, bookingId: mongoose.Types.ObjectId, at: Date): Promise<void> {
  await DriverStateModel.updateOne({ driverId }, { $inc: { capacityUsed: -seats }, $set: { seatsChangedAt: at } })
  await DriverStateModel.updateOne({ driverId, soloBookingId: bookingId }, { $set: { soloBookingId: null } })
}

/** Seats left alone this long after a change, so the repair never races an accept or a drop-off in flight. */
export const SEAT_REPAIR_QUIET_MS = 30_000

/**
 * Sweep step: a driver's seat count is recomputed from their seated rides, in case a crash between a ride's
 * status write and its seat release left it wrong. Returns how many drivers were repaired.
 */
export async function repairSeats(deps: AppDeps): Promise<number> {
  const quiet = new Date(deps.now().getTime() - SEAT_REPAIR_QUIET_MS)
  const seated = await Booking.find({ status: { $in: SEATED_STATUSES }, driverId: { $ne: null } }, { driverId: 1, seats: 1, kind: 1 }).lean<BookingDoc[]>()
  const want = new Map<string, { used: number; solo: mongoose.Types.ObjectId | null }>()
  for (const b of seated) {
    const w = want.get(String(b.driverId)) ?? { used: 0, solo: null }
    w.used += b.seats
    if (b.kind === 'SOLO') w.solo = b._id
    want.set(String(b.driverId), w)
  }
  const states = await DriverStateModel.find({ $or: [{ seatsChangedAt: null }, { seatsChangedAt: { $lte: quiet } }] }, { driverId: 1, capacityUsed: 1, soloBookingId: 1, seatsChangedAt: 1 }).lean()
  let n = 0
  for (const s of states) {
    const w = want.get(String(s.driverId)) ?? { used: 0, solo: null }
    if (s.capacityUsed === w.used && String(s.soloBookingId ?? '') === String(w.solo ?? '')) continue
    // Conditional on nothing having changed since we read it.
    const res = await DriverStateModel.updateOne(
      { _id: s._id, capacityUsed: s.capacityUsed, seatsChangedAt: s.seatsChangedAt ?? null },
      { $set: { capacityUsed: w.used, soloBookingId: w.solo } },
    )
    if (res.modifiedCount) {
      console.warn(`seat repair: driver ${String(s.driverId)} ${s.capacityUsed} -> ${w.used}`)
      n += 1
    }
  }
  return n
}
