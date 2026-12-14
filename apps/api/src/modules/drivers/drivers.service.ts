// Driver online state and GPS fixes (spec §13). Zones come from core driverZone on the server's TODA pack.
import type { FixBody } from '@todago/contracts'
import { driverZone, scheduleAllows, type LngLat } from '@todago/core'
import mongoose from 'mongoose'
import type { AppDeps } from '../../deps.ts'
import { fail } from '../../lib/errors.ts'
import { DriverProfile } from '../accounts/profiles.model.ts'
import { currentSchedule } from '../schedule/schedule.model.ts'
import { todaLines } from '../todas/todas.service.ts'
import { DriverStateModel, type DriverStateDoc } from './driver-state.model.ts'

const FIX_MIN_GAP_MS = 1000

export interface Fix {
  point: LngLat
  accuracyM: number
  at: Date
}
/** Run after every accepted fix: the location relay (stops) and the walk-in meter register here. */
export type FixHook = (deps: AppDeps, driverId: string, fix: Fix, prev: Fix | null) => Promise<void>
export const fixHooks: FixHook[] = []

/** Ride statuses that hold a driver (they can't go offline with one). */
export const DRIVER_ACTIVE = ['assigned', 'arrived', 'on_trip', 'awaiting_payment'] as const

export async function hasActiveRides(driverId: string): Promise<boolean> {
  const id = new mongoose.Types.ObjectId(driverId)
  return (await mongoose.connection.collection('bookings').countDocuments({ driverId: id, status: { $in: DRIVER_ACTIVE } }, { limit: 1 })) > 0
}

async function profileOf(driverId: string) {
  const p = await DriverProfile.findOne({ accountId: driverId }).lean()
  if (!p) fail(404, 'not_found')
  return p
}

/** The driver's state, created on first use with the capacity from the profile. */
export async function ensureDriverState(driverId: string): Promise<DriverStateDoc> {
  const existing = await DriverStateModel.findOne({ driverId }).lean<DriverStateDoc>()
  if (existing) return existing
  const profile = await profileOf(driverId)
  return (await DriverStateModel.findOneAndUpdate(
    { driverId },
    { $setOnInsert: { driverId, capacityTotal: profile.capacity } },
    { upsert: true, new: true },
  ).lean<DriverStateDoc>())!
}

/** May this driver take rides right now? (approved documents, and the schedule allows the trike's colour) */
export async function assertCanDrive(deps: AppDeps, driverId: string): Promise<void> {
  const profile = await profileOf(driverId)
  if (profile.verification?.status !== 'approved') fail(403, 'driver_unverified')
  if (!scheduleAllows(await currentSchedule(), profile.trikeColor, deps.now())) fail(403, 'schedule_closed')
}

export async function setOnline(deps: AppDeps, driverId: string, online: boolean): Promise<DriverStateDoc> {
  await ensureDriverState(driverId)
  if (online) await assertCanDrive(deps, driverId)
  else if (await hasActiveRides(driverId)) fail(409, 'has_active_rides')
  // Capacity follows the profile each time the driver goes online.
  const capacityTotal = (await profileOf(driverId)).capacity
  return (await DriverStateModel.findOneAndUpdate(
    { driverId },
    { online, ...(online ? { lastSeenAt: deps.now(), capacityTotal } : {}) },
    { new: true },
  ).lean<DriverStateDoc>())!
}

/** Records a fix unless one came less than 1 s ago. The throttle is one conditional update, so parallel fixes can't both pass. */
export async function recordFix(deps: AppDeps, driverId: string, body: FixBody): Promise<{ accepted: boolean }> {
  await ensureDriverState(driverId)
  const now = deps.now()
  const zone = driverZone(body.point, await todaLines())
  const before = await DriverStateModel.findOneAndUpdate(
    { driverId, $or: [{ lastFixAt: null }, { lastFixAt: { $lte: new Date(now.getTime() - FIX_MIN_GAP_MS) } }] },
    {
      location: { type: 'Point', coordinates: body.point },
      accuracyM: body.accuracyM,
      lastSeenAt: now,
      lastFixAt: now,
      zoneTodaId: zone ? new mongoose.Types.ObjectId(zone) : null,
    },
    { new: false },
  ).lean<DriverStateDoc>()
  if (!before) return { accepted: false }
  const prev: Fix | null =
    before.location?.coordinates && before.lastFixAt
      ? { point: [before.location.coordinates[0]!, before.location.coordinates[1]!], accuracyM: before.accuracyM ?? 0, at: before.lastFixAt }
      : null
  const fix: Fix = { point: body.point, accuracyM: body.accuracyM, at: now }
  for (const hook of fixHooks) await hook(deps, driverId, fix, prev)
  return { accepted: true }
}
