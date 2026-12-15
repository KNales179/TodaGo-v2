// The demo seed (spec §16): fills an empty (or demo) database with the sample world, with fixed ids.
import type { DemoLoginOut } from '@todago/contracts'
import { DEFAULT_FARE_CONFIG, WEEK_DAYS } from '@todago/core'
import mongoose from 'mongoose'
import { bump } from '../../lib/meta.ts'
import { serverPack } from '../../lib/town-pack.ts'
import { Account } from '../accounts/account.model.ts'
import { FareVersion } from '../fares/fares.service.ts'
import { ScheduleConfig } from '../schedule/schedule.model.ts'
import { TODA_PACK_KEY } from '../todas/todas.service.ts'
import { DemoMeta } from './demo-meta.model.ts'
import { DEMO_LOGINS } from './logins.ts'
import { seedHistory } from './seed-history.ts'
import { seedPeople, seedTodas } from './seed-people.ts'

const DAY = 86_400_000
const LUCENA_OFFSET = 8 * 3_600_000
const RESET_HOUR = 3
/** resetDay while a seed is under way: earlier than any real day, so the reset step seeds again. */
const SEEDING = '0000-00-00'

/** The Lucena date whose 03:00 reset has most recently passed at `now`, as YYYY-MM-DD. */
export const resetDayOf = (now: Date) => new Date(now.getTime() + LUCENA_OFFSET - RESET_HOUR * 3_600_000).toISOString().slice(0, 10)

/** True for a database the demo seeded, or one with no accounts at all. Anything else is never wiped. */
export async function canSeed(): Promise<boolean> {
  if (await DemoMeta.exists({ key: 'demo' })) return true
  return !(await Account.exists({}))
}

/** Empties every collection (indexes stay). Callers check canSeed first. */
export async function wipeDemo(): Promise<void> {
  const db = mongoose.connection.db
  if (!db) throw new Error('not connected')
  for (const c of await db.collections()) await c.deleteMany({})
}

export async function seedDemo(o: { now: Date; packsDir: string }): Promise<{ logins: DemoLoginOut[] }> {
  if (!(await canSeed())) throw new Error('not a demo database: it has accounts and no demo seed marker, so nothing was changed')
  const pack = serverPack(o.packsDir)
  if (!pack) throw new Error(`pack_missing: no town pack under ${o.packsDir}`)
  await wipeDemo()
  const { now } = o
  // The marker goes in first: a seed cut off part-way still counts as a demo, and the next sweep seeds it whole.
  await DemoMeta.create({ key: 'demo', seededAt: now, resetDay: SEEDING })
  await FareVersion.create({ version: 1, ...DEFAULT_FARE_CONFIG, effectiveFrom: new Date(now.getTime() - 60 * DAY), createdBy: null })
  // Both colours all week, so the schedule never blocks the demo.
  await ScheduleConfig.create({ key: 'global', days: Object.fromEntries(WEEK_DAYS.map((d) => [d, [{ start: '00:00', end: '24:00', allowed: 'both' }]])) })
  await seedTodas()
  await bump(TODA_PACK_KEY)
  const people = await seedPeople(now)
  await seedHistory(pack, now, people, people.admin)
  await DemoMeta.updateOne({ key: 'demo' }, { $set: { resetDay: resetDayOf(now) } })
  return { logins: DEMO_LOGINS }
}
