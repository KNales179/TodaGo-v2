// The walk-in meter (spec §13): core classifyFix keeps good fixes; each kept fix adds the road distance from the
// last kept one (core legRoute on the server's pack). Drop-off prices the metered distance with core quoteFare.
import { classifyFix, legRoute, quoteFare, type Fix as CoreFix, type LngLat } from '@todago/core'
import type { AppDeps } from '../../deps.ts'
import { serverPack } from '../../lib/town-pack.ts'
import { Booking, type BookingDoc } from '../bookings/booking.model.ts'
import { afterTransition } from '../bookings/transition.ts'
import { DriverStateModel } from '../drivers/driver-state.model.ts'
import { fixHooks, type Fix } from '../drivers/drivers.service.ts'
import { currentFares } from '../fares/fares.service.ts'

export const toCoreFix = (f: { point: LngLat; accuracyM: number; at: Date }): CoreFix => ({ lon: f.point[0], lat: f.point[1], accuracy: f.accuracyM, t: f.at.getTime() })

function legM(deps: AppDeps, from: LngLat, to: LngLat): number {
  const pack = serverPack(deps.config.packsDir)
  return pack ? legRoute(pack, from, to).distanceM : 0
}

fixHooks.push(async (deps: AppDeps, driverId: string, fix: Fix) => {
  const rides = await Booking.find({ driverId, kind: 'WALK_IN', status: 'on_trip' }, { meterLastFix: 1 }).lean<Pick<BookingDoc, '_id' | 'meterLastFix'>[]>()
  for (const r of rides) {
    const last = r.meterLastFix ? { ...r.meterLastFix, at: new Date(r.meterLastFix.at) } : null
    if (classifyFix(last ? toCoreFix(last) : null, toCoreFix(fix)) !== 'ok') continue
    const add = last ? legM(deps, last.point, fix.point) : 0
    // Applied only if no other fix moved the meter in the meantime.
    await Booking.updateOne(
      { _id: r._id, status: 'on_trip', 'meterLastFix.at': last ? last.at : null },
      { $inc: { meterM: add }, $set: { meterLastFix: { point: fix.point, accuracyM: fix.accuracyM, at: fix.at } } },
    )
  }
})

// A walk-in's fare is set at drop-off, from the meter, under the current fare version.
afterTransition.push(async (deps, _before, after, event) => {
  if (event !== 'drop_off' || after.kind !== 'WALK_IN') return
  const now = deps.now()
  const fares = await currentFares(now)
  const meterM = Math.max(after.meterM ?? 0, 1)
  const priced = quoteFare({ bookingType: 'WALK_IN', distanceKm: meterM / 1000, now }, fares.config)
  if (!priced.ok) return
  const state = await DriverStateModel.findOne({ driverId: after.driverId }, { location: 1 }).lean()
  const at = state?.location?.coordinates ?? after.pickup.point
  await Booking.updateOne(
    { _id: after._id },
    { fare: priced.quote, faresVersion: fares.version, distanceM: after.meterM ?? 0, dropoff: { point: [at[0], at[1]], label: 'Walk-in drop-off' } },
  )
})
