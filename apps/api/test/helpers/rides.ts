// Ride-test setup: approved drivers, TODAs on real Lucena roads, quotes and bookings.
import type { LngLat } from '@todago/core'
import type { AppDeps } from '../../src/deps.ts'
import { DriverProfile } from '../../src/modules/accounts/profiles.model.ts'
import { Toda, TodaLineModel } from '../../src/modules/todas/toda.model.ts'
import { bumpTodaPack } from '../../src/modules/todas/todas.service.ts'
import { seedAccount } from './accounts.ts'

/** A supertest agent from makeTestApp or live(). */
export type Http = { post: (path: string) => import('supertest').Test }

/** A driver whose documents are approved, optionally in a TODA, with a GCash number, colour and capacity. */
export async function approvedDriver(
  deps: AppDeps,
  opts: { todaId?: string | null; gcash?: string | null; trikeColor?: string; capacity?: 4 | 6 } = {},
) {
  const d = await seedAccount(deps, 'driver', { todaId: opts.todaId ?? null })
  await DriverProfile.updateOne(
    { accountId: d.id },
    {
      'verification.status': 'approved',
      'payout.gcashNumber': opts.gcash === undefined ? '+639181112222' : opts.gcash,
      ...(opts.trikeColor ? { trikeColor: opts.trikeColor } : {}),
      ...(opts.capacity ? { capacity: opts.capacity } : {}),
    },
  )
  return d
}

/** A TODA with its terminal at `terminal` and one main line along `path`, written straight to the database. */
export async function seedToda(terminal: LngLat, path: LngLat[], name = `TODA ${Math.random().toString(36).slice(2, 7)}`) {
  const toda = await Toda.create({ name, terminal: { type: 'Point', coordinates: terminal }, zoneRadiusM: 0, barangay: '', active: true })
  await TodaLineModel.create({ todaId: toda._id, name: `${name} main`, path: { type: 'LineString', coordinates: path }, stops: [], isMain: true })
  await bumpTodaPack()
  return String(toda._id)
}

/** Puts a driver online at `point` (REST). */
export async function goOnline(http: Http, auth: Record<string, string>, point: LngLat) {
  await http.post('/v1/driver/online').set(auth).send({ online: true }).expect(200)
  await http.post('/v1/driver/location').set(auth).send({ point, accuracyM: 10 }).expect(200)
}
