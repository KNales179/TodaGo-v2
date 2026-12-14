// The sweep (spec §13): the time-driven work, in one function. The server runs it every 5 s; tests call it with a
// moved clock. Every step is a conditional update, so a second run (or two at once) changes nothing.
import { DISPATCH } from '@todago/core'
import type { AppDeps } from '../deps.ts'
import { Booking, type BookingDoc } from '../modules/bookings/booking.model.ts'
import { transition } from '../modules/bookings/transition.ts'
import { offerRide } from '../modules/dispatch/dispatch.service.ts'
import { repairSeats } from '../modules/dispatch/seats.ts'
import { DriverStateModel } from '../modules/drivers/driver-state.model.ts'
import { ApiError } from './errors.ts'

export const DRIVER_OFFLINE_MS = 600_000

/** Extra steps (discount expiry) register here; each returns how many things it changed. */
export const sweepSteps: { name: string; run: (deps: AppDeps) => Promise<number> }[] = []

async function expireRides(deps: AppDeps): Promise<number> {
  const cutoff = new Date(deps.now().getTime() - DISPATCH.EXPIRE_MS)
  const due = await Booking.find({ status: 'requested', requestedAt: { $lte: cutoff } }, { _id: 1 }).lean()
  let n = 0
  for (const b of due) {
    try {
      await transition(deps, String(b._id), 'expire', { kind: 'system', id: null })
      n += 1
    } catch (err) {
      // Accepted or cancelled in the meantime: nothing to expire.
      if (!(err instanceof ApiError && err.status === 409)) throw err
    }
  }
  return n
}

async function offerOpenRides(deps: AppDeps): Promise<number> {
  const rides = await Booking.find({ status: 'requested' }).lean<BookingDoc[]>()
  let n = 0
  for (const b of rides) n += (await offerRide(deps, b)).length
  return n
}

async function staleDriversOffline(deps: AppDeps): Promise<number> {
  const res = await DriverStateModel.updateMany({ online: true, lastSeenAt: { $lt: new Date(deps.now().getTime() - DRIVER_OFFLINE_MS) } }, { online: false })
  return res.modifiedCount
}

/** A step that throws is logged and reported as -1; the rest still run. After a stop, steps are skipped (0). */
async function step(deps: AppDeps, name: string, run: (deps: AppDeps) => Promise<number>, stopped: () => boolean): Promise<number> {
  if (stopped()) return 0
  try {
    return await run(deps)
  } catch (err) {
    console.error(`sweep step ${name} failed`, err)
    return -1
  }
}

export async function runSweep(deps: AppDeps, stopped: () => boolean = () => false): Promise<{ offered: number; expired: number; offline: number } & Record<string, number>> {
  const out: Record<string, number> = {}
  out.expired = await step(deps, 'expired', expireRides, stopped)
  out.offered = await step(deps, 'offered', offerOpenRides, stopped)
  out.offline = await step(deps, 'offline', staleDriversOffline, stopped)
  out.seatRepair = await step(deps, 'seatRepair', repairSeats, stopped)
  for (const s of sweepSteps) out[s.name] = await step(deps, s.name, s.run, stopped)
  return out as { offered: number; expired: number; offline: number } & Record<string, number>
}
