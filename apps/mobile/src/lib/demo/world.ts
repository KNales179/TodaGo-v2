// The phone demo's sample world (spec §16): the demo person, the six TODAs, where they stand, and a month of
// history dated from today. Plain TypeScript, tested in node.
import type { MeOut, Place, TodaOut, TokensOut } from '@todago/contracts'
import type { LngLat } from '@todago/core'
import { PEOPLE, pointAlong, SAMPLE_TODAS, sampleTrips, toTodaLines, type SampleTrip } from '@todago/demo'
import type { Town } from '../pack/pack.logic.ts'
import type { DemoRide } from './state.ts'

export type DemoRole = 'passenger' | 'driver'

export const DEMO_BASE = 'demo://phone'
const DAY = 86_400_000

/** Ids look like the server's (24 hex characters), so the app's schemas accept them. */
let seq = 0
export const newId = () => `de${(++seq).toString(16).padStart(22, '0')}`

export const todaIdOf = (key: string) => `toda-${key}`
export const TODA_LINES = toTodaLines(SAMPLE_TODAS, todaIdOf)
export const HOME_TODA = SAMPLE_TODAS[0]!
const homeLine = HOME_TODA.lines.find((l) => l.isMain)!

/** The demo passenger stands 250 m along Sampaguita TODA's main line; the demo driver starts at its terminal. */
export const DEMO_HOME: Place = { point: pointAlong(homeLine.path, 250), label: 'Near Grand Central Terminal' }
export const DEMO_TERMINAL: LngLat = HOME_TODA.terminal

export const DEMO_ACCOUNT = (role: DemoRole) => ({
  id: role === 'passenger' ? 'de00000000000000000000a1' : 'de00000000000000000000a2',
  email: `${role}@demo.phone`,
  roles: [role],
  status: 'active' as const,
  suspendedUntil: null,
  emailVerified: true,
})

export const DEMO_TOKENS: TokensOut = { accessToken: 'demo-access', refreshToken: 'demo-refresh', account: DEMO_ACCOUNT('passenger') }
export const demoTokens = (role: DemoRole): TokensOut => ({ ...DEMO_TOKENS, account: DEMO_ACCOUNT(role) })

export function demoMe(role: DemoRole, now: number): MeOut {
  const account = { ...DEMO_ACCOUNT(role), displayName: null, demo: true }
  if (role === 'passenger') {
    const p = PEOPLE.passengers[0]!
    return {
      account,
      passenger: { name: p.name, phone: p.phone, emergencyContact: null, discount: { kind: 'student', status: 'approved', validUntil: new Date(now + 365 * DAY).toISOString() } },
    }
  }
  const d = PEOPLE.drivers[0]!
  return {
    account,
    driver: {
      name: d.name,
      phone: d.phone,
      licenseNo: 'DMO-DRIVER',
      plate: d.plate!,
      trikeColor: d.trikeColor!,
      capacity: 4,
      todaId: todaIdOf(HOME_TODA.key),
      isPresident: false,
      verification: { status: 'approved', reviewedBy: null, note: null },
      payout: { gcashNumber: d.phone },
    },
  }
}

export const demoTodas = (): TodaOut[] =>
  SAMPLE_TODAS.map((t) => ({
    id: todaIdOf(t.key),
    name: t.name,
    terminal: t.terminal,
    zoneRadiusM: t.zoneRadiusM,
    barangay: t.barangay,
    active: true,
    lines: t.lines.map((l, i) => ({ id: `${todaIdOf(t.key)}-${i}`, todaId: todaIdOf(t.key), name: l.name, path: l.path, stops: l.stops, isMain: l.isMain })),
  }))

/** A sample driver of a TODA (the passenger's simulated drivers and history). */
export function driverCard(todaKey: string) {
  const i = Math.max(0, SAMPLE_TODAS.findIndex((t) => t.key === todaKey))
  const d = PEOPLE.drivers[5 + i]!
  return { id: `de0000000000000000000d${(10 + i).toString(16)}`, name: d.name, phone: d.phone, plate: d.plate!, trikeColor: d.trikeColor!, rating: 4.8 }
}
export const passengerCard = (i: number) => {
  const p = PEOPLE.passengers[1 + (i % (PEOPLE.passengers.length - 1))]!
  return { name: p.name, phone: p.phone }
}

const seats = (t: SampleTrip) => (t.kind === 'GROUP' ? t.partySize : t.kind === 'SOLO' ? 4 : 1)

/** A month of finished rides for the demo person, newest first. */
export function demoHistory(role: DemoRole, town: Town, now: number): DemoRide[] {
  const me = demoMe(role, now)
  const discount = role === 'passenger' ? { kind: 'student' as const, approved: true, validUntil: new Date(now + 365 * DAY) } : null
  const trips =
    role === 'passenger'
      ? sampleTrips(town.pack, SAMPLE_TODAS, new Date(now), { count: 30, seed: 21, discount })
      : sampleTrips(town.pack, [HOME_TODA], new Date(now), { count: 30, seed: 22 })
  return trips
    .map((t, i): DemoRide => {
      const id = newId()
      const done = t.status === 'completed'
      const gcash = role === 'driver' ? me.driver!.payout.gcashNumber : driverCard(t.todaKey).phone
      return {
        id,
        kind: t.kind,
        status: t.status,
        partySize: t.partySize,
        seats: seats(t),
        pickup: t.pickup,
        dropoff: t.dropoff,
        route: t.route,
        distanceM: t.distanceM,
        todaId: todaIdOf(t.todaKey),
        zone: 'INTODA',
        fare: t.fare,
        faresVersion: 1,
        payment: { method: t.payment, gcashNumber: t.payment === 'gcash' ? gcash : null, claimedAt: null, confirmedAt: done ? t.finishedAt.toISOString() : null },
        bookedFor: null,
        stops: [],
        requestedAt: t.requestedAt.toISOString(),
        acceptedAt: new Date(t.requestedAt.getTime() + 60_000).toISOString(),
        finishedAt: t.finishedAt.toISOString(),
        cancelReason: done ? null : 'Changed my plans',
        meterM: null,
        driver: role === 'passenger' ? driverCard(t.todaKey) : { id: me.account.id, name: me.driver!.name, phone: me.driver!.phone, plate: me.driver!.plate, trikeColor: me.driver!.trikeColor, rating: 4.9 },
        passenger: role === 'driver' ? passengerCard(i) : { name: me.passenger!.name, phone: me.passenger!.phone },
      }
    })
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
}

