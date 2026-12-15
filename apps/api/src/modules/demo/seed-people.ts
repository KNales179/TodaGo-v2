// The seeded people (spec §16): the four demo logins, three bots, sample drivers and passengers, the TODAs.
import { PEOPLE, SAMPLE_TODAS, type Person, type SampleToda } from '@todago/demo'
import type mongoose from 'mongoose'
import { randomBytes } from 'node:crypto'
import { hashPassword } from '../../lib/password.ts'
import { Account } from '../accounts/account.model.ts'
import { DriverProfile, PassengerProfile } from '../accounts/profiles.model.ts'
import { DriverStateModel } from '../drivers/driver-state.model.ts'
import { Toda, TodaLineModel } from '../todas/toda.model.ts'
import { demoId } from './ids.ts'
import { DEMO_LOGINS, DEMO_PASSWORD, DEMO_TOTP_SECRET } from './logins.ts'

const DAY = 86_400_000
type Id = mongoose.Types.ObjectId

export interface SeededDriver {
  id: Id
  person: Person
  todaKey: string | null
  approved: boolean
}
export interface SeededPeople {
  passenger: Id
  driver: Id
  president: Id
  admin: Id
  bots: Id[]
  /** Approved drivers by TODA key, the demo driver and president included: who drove the sample history. */
  driversByToda: Map<string, Id[]>
  passengers: Id[]
  suspendedPassenger: Id
  bannedDriver: Id
  pendingDrivers: Id[]
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '')
const point = (p: [number, number]) => ({ type: 'Point' as const, coordinates: p })
export const todaIdOf = (key: string) => demoId(`toda:${key}`)

export async function seedTodas(): Promise<void> {
  await Toda.insertMany(
    SAMPLE_TODAS.map((t) => ({ _id: todaIdOf(t.key), name: t.name, terminal: point(t.terminal), zoneRadiusM: t.zoneRadiusM, barangay: t.barangay, active: true })),
  )
  await TodaLineModel.insertMany(
    SAMPLE_TODAS.flatMap((t) =>
      t.lines.map((l, i) => ({
        _id: demoId(`line:${t.key}:${i}`),
        todaId: todaIdOf(t.key),
        name: l.name,
        path: { type: 'LineString', coordinates: l.path },
        stops: l.stops.map((s) => ({ name: s.name, point: point(s.point) })),
        isMain: l.isMain,
      })),
    ),
  )
}

export async function seedPeople(now: Date): Promise<SeededPeople> {
  const demoHash = await hashPassword(DEMO_PASSWORD)
  // Sample accounts can't be logged into: nobody knows this password.
  const lockedHash = await hashPassword(randomBytes(24).toString('base64'))
  const login = (role: string) => DEMO_LOGINS.find((l) => l.role === role)!
  const accounts: Record<string, unknown>[] = []
  const drivers: Record<string, unknown>[] = []
  const passengers: Record<string, unknown>[] = []
  const states: Record<string, unknown>[] = []
  const byToda = new Map<string, Id[]>(SAMPLE_TODAS.map((t) => [t.key, []]))
  const yearOn = new Date(now.getTime() + 365 * DAY)

  const account = (key: string, email: string, roles: string[], extra: Record<string, unknown> = {}) => {
    const _id = demoId(`account:${key}`)
    accounts.push({ _id, email, passwordHash: extra.demo ? demoHash : lockedHash, roles, emailVerified: true, ...extra })
    return _id
  }
  const driver = (key: string, p: Person, toda: SampleToda | null, opts: { approved?: boolean; president?: boolean; extra?: Record<string, unknown> } = {}) => {
    const roles = opts.president ? ['driver', 'president'] : ['driver']
    const role = opts.extra?.demo as string | undefined
    const email = role ? login(role).email : `${slug(p.name)}@example.com`
    const id = account(key, email, roles, opts.extra)
    const approved = opts.approved ?? true
    drivers.push({
      accountId: id,
      name: p.name,
      phone: p.phone,
      licenseNo: `DMO-${key.toUpperCase().slice(0, 12)}`,
      plate: p.plate,
      trikeColor: p.trikeColor ?? 'yellow',
      capacity: 4,
      todaId: toda ? todaIdOf(toda.key) : null,
      isPresident: !!opts.president,
      verification: { status: approved ? 'approved' : 'pending', reviewedBy: null, note: null },
      payout: { gcashNumber: p.phone, pendingGcash: null },
    })
    if (toda && approved) byToda.get(toda.key)!.push(id)
    return id
  }
  const passenger = (key: string, p: Person, discount: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => {
    const role = extra.demo as string | undefined
    const email = role ? login(role).email : `${slug(p.name)}@example.com`
    const id = account(key, email, ['passenger'], extra)
    passengers.push({ accountId: id, name: p.name, phone: p.phone, discount: { kind: null, status: 'none', validUntil: null, ...discount } })
    return id
  }

  const [sampaguita, narra] = SAMPLE_TODAS
  const D = PEOPLE.drivers
  const P = PEOPLE.passengers
  const out = {
    passenger: passenger('demo-passenger', P[0]!, { kind: 'student', status: 'approved', validUntil: yearOn }, { demo: 'passenger' }),
    driver: driver('demo-driver', D[0]!, sampaguita!, { extra: { demo: 'driver' } }),
    president: driver('demo-president', D[1]!, narra!, { president: true, extra: { demo: 'president' } }),
    admin: account('demo-admin', login('admin').email, ['admin'], { demo: 'admin', displayName: 'Demo Admin', totpSecret: DEMO_TOTP_SECRET }),
    bots: [2, 3, 4].map((i) => driver(`bot-${i}`, D[i]!, null, { extra: { bot: true } })),
  }
  // Twelve sample drivers around the TODAs: four parked online at their terminal, two waiting for review, one banned.
  const sample = D.slice(5, 17).map((p, i) => {
    const toda = SAMPLE_TODAS[i % SAMPLE_TODAS.length]!
    const pending = i >= 10
    const parked = i < 4
    const id = driver(`driver-${i}`, p, toda, { approved: !pending, extra: parked ? { parked: true } : {} })
    if (parked) states.push({ driverId: id, online: true, lastSeenAt: now, location: point(toda.terminal), accuracyM: 10, zoneTodaId: todaIdOf(toda.key), capacityTotal: 4 })
    return id
  })
  const samplePassengers = P.slice(1, 13).map((p, i) =>
    passenger(`passenger-${i}`, p, i === 0 ? { kind: 'senior', status: 'pending', validUntil: yearOn } : i === 1 ? { kind: 'pwd', status: 'pending', validUntil: yearOn } : {}),
  )
  const suspendedPassenger = samplePassengers[2]!
  const bannedDriver = sample[9]!
  for (const a of accounts) {
    if (a._id === suspendedPassenger) Object.assign(a, { status: 'suspended', suspendedUntil: new Date(now.getTime() + 7 * DAY), statusReason: 'Repeated no-shows on booked rides' })
    if (a._id === bannedDriver) Object.assign(a, { status: 'banned', statusReason: 'Unsafe driving reported by several passengers' })
  }
  // The banned driver no longer drives the sample history.
  for (const ids of byToda.values()) ids.splice(0, ids.length, ...ids.filter((x) => x !== bannedDriver))

  await Account.insertMany(accounts)
  await DriverProfile.insertMany(drivers)
  await PassengerProfile.insertMany(passengers)
  await DriverStateModel.insertMany(states)
  return { ...out, driversByToda: byToda, passengers: samplePassengers, suspendedPassenger, bannedDriver, pendingDrivers: sample.slice(10) }
}
