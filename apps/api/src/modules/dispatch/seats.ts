// Seats on a trike, changed only by conditional $inc on DriverState (spec §13), so no race can overbook.
import type { BookingType } from '@todago/core'
import type mongoose from 'mongoose'
import { DriverStateModel } from '../drivers/driver-state.model.ts'

/** Seats a ride takes: CLASSIC and WALK_IN 1, GROUP its party, SOLO the whole trike (core seatsNeeded). */
export function seatsFor(kind: BookingType, partySize: number, capacityTotal: number): number {
  if (kind === 'SOLO') return capacityTotal
  if (kind === 'GROUP') return partySize
  return 1
}

/** Takes `seats` if they fit, the trike isn't locked to a SOLO ride, and (for SOLO) it is empty. True when taken. */
export async function reserveSeats(driverId: string, seats: number, solo: boolean, bookingId: mongoose.Types.ObjectId): Promise<boolean> {
  const res = await DriverStateModel.updateOne(
    {
      driverId,
      soloBookingId: null,
      ...(solo ? { capacityUsed: 0 } : {}),
      $expr: { $lte: [{ $add: ['$capacityUsed', seats] }, '$capacityTotal'] },
    },
    { $inc: { capacityUsed: seats }, ...(solo ? { $set: { soloBookingId: bookingId } } : {}) },
  )
  return res.modifiedCount === 1
}

export async function releaseSeats(driverId: string, seats: number, bookingId: mongoose.Types.ObjectId): Promise<void> {
  await DriverStateModel.updateOne({ driverId }, { $inc: { capacityUsed: -seats } })
  await DriverStateModel.updateOne({ driverId, soloBookingId: bookingId }, { $set: { soloBookingId: null } })
}
