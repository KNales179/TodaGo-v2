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

export const TRIP = {
  pickup: { point: [121.6172, 13.9318] as LngLat, label: 'Lucena centre' },
  dropoff: { point: null as unknown as LngLat, label: 'SM City Lucena' },
}

/** A server quote for `auth` (centre → SM City Lucena unless overridden). */
export async function quote(http: Http, auth: Record<string, string>, over: Record<string, unknown> = {}) {
  const { SM } = await import('./places.ts')
  const res = await http
    .post('/v1/quotes')
    .set(auth)
    .send({ pickup: TRIP.pickup, dropoff: { ...TRIP.dropoff, point: SM }, bookingType: 'CLASSIC', ...over })
  if (res.status !== 201) throw new Error(`quote ${res.status} ${JSON.stringify(res.body)}`)
  return res.body as { quoteId: string; options: { fare: { total: number } }[]; todaId: string | null; zone: string }
}

/** Quote then book; returns the booking response (check its status yourself). */
export async function book(http: Http, auth: Record<string, string>, opts: { quote?: Record<string, unknown>; book?: Record<string, unknown> } = {}) {
  const q = await quote(http, auth, opts.quote)
  return http.post('/v1/bookings').set(auth).send({ quoteId: q.quoteId, optionIndex: 0, payment: 'cash', ...opts.book })
}

/** A ride booked by a new passenger and accepted by `driver` (who must be online near the centre). */
export async function acceptedRide(deps: AppDeps, http: Http & { get: (path: string) => import('supertest').Test }, driver: { auth: Record<string, string> }) {
  const p = await seedAccount(deps, 'passenger')
  const res = await book(http, p.auth)
  const id = res.body.booking.id as string
  await http.post(`/v1/bookings/${id}/accept`).set(driver.auth).expect(200)
  return { p, id }
}

/** Drives an accepted ride to completed. */
export async function completeRide(http: Http, driver: { auth: Record<string, string> }, id: string) {
  for (const event of ['arrive', 'board', 'drop_off', 'confirm_paid']) await http.post(`/v1/bookings/${id}/progress`).set(driver.auth).send({ event }).expect(200)
}
