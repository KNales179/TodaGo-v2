// Stops replace the old tasks (spec §13): board marks the pickup done, drop-off the drop-off. The driver's list
// shows a drop-off only after its pickup, their own order first, then the rest nearest first.
import type { StopOut } from '@todago/contracts'
import { distM, type LngLat } from '@todago/core'
import type { AppDeps } from '../../deps.ts'
import { setNextDropoff } from '../dispatch/dispatch.service.ts'
import { DriverStateModel, type DriverStateDoc } from '../drivers/driver-state.model.ts'
import { fixHooks } from '../drivers/drivers.service.ts'
import { Booking, SEATED_STATUSES, type BookingDoc } from './booking.model.ts'
import { toStopOut } from './booking-out.ts'
import { afterTransition } from './transition.ts'

const ll = (p: number[]) => [p[0]!, p[1]!] as LngLat

afterTransition.push(async (deps, _before, after, event) => {
  const kind = event === 'board' ? 'pickup' : event === 'drop_off' ? 'dropoff' : null
  if (event === 'confirm_paid') await Booking.updateOne({ _id: after._id }, { 'payment.confirmedAt': deps.now() })
  if (kind) await Booking.updateOne({ _id: after._id }, { $set: { 'stops.$[s].doneAt': deps.now() } }, { arrayFilters: [{ 's.kind': kind, 's.doneAt': null }] })
})

/** Open stops of the driver's seated rides, in the order the driver should take them. */
export async function listStops(driverId: string, pos: LngLat | null): Promise<StopOut[]> {
  const [rides, state] = await Promise.all([
    Booking.find({ driverId, status: { $in: SEATED_STATUSES } }).lean<BookingDoc[]>(),
    DriverStateModel.findOne({ driverId }, { stopOrder: 1 }).lean<Pick<DriverStateDoc, 'stopOrder'>>(),
  ])
  const open = rides.flatMap((b) => {
    const pickupDone = b.stops.some((s) => s.kind === 'pickup' && s.doneAt)
    return b.stops.filter((s) => !s.doneAt && (s.kind === 'pickup' || pickupDone)).map(toStopOut(b))
  })
  const rank = new Map((state?.stopOrder ?? []).map((id, i) => [id, i]))
  const near = (s: StopOut) => (pos ? distM(pos, s.point) : 0)
  return open.sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity) || near(a) - near(b))
}

// Dispatch's heading check follows the driver's own list: the first drop-off in it, else the nearest assigned one.
setNextDropoff(async (driverId, pos) => {
  const first = (await listStops(driverId, pos)).find((s) => s.kind === 'dropoff')
  if (first) return first.point
  const rides = await Booking.find({ driverId, status: { $in: SEATED_STATUSES } }, { stops: 1 }).lean<Pick<BookingDoc, 'stops'>[]>()
  const drops = rides.flatMap((r) => r.stops.filter((s) => s.kind === 'dropoff' && !s.doneAt).map((s) => ll(s.point)))
  return drops.sort((a, b) => distM(pos, a) - distM(pos, b))[0] ?? null
})

// Each accepted fix goes to the passengers waiting for or riding with this driver.
fixHooks.push(async (deps: AppDeps, driverId, fix) => {
  if (!deps.realtime) return
  const rides = await Booking.find({ driverId, status: { $in: SEATED_STATUSES }, passengerId: { $ne: null } }, { passengerId: 1 }).lean()
  for (const b of rides) deps.realtime.emitToAccount(String(b.passengerId), 'ride:driver_location', { bookingId: String(b._id), point: fix.point })
})
