// The nightly demo reset (spec §16): at 03:00 Lucena time, once per Lucena day, the database is emptied and seeded
// again and every socket is dropped. A demo database with no seed is seeded the same way. Demo mode only, and never
// a database that has accounts but no seed marker.
import type { AppDeps } from '../../deps.ts'
import { DemoMeta } from './demo-meta.model.ts'
import { canSeed, resetDayOf, seedDemo } from './seed.ts'

let warned = false

export async function demoReset(deps: AppDeps): Promise<number> {
  if (!deps.config.demoMode) return 0
  const now = deps.now()
  const meta = await DemoMeta.findOne({ key: 'demo' }).lean()
  if (meta && meta.resetDay >= resetDayOf(now)) return 0
  if (!meta && !(await canSeed())) {
    if (!warned) console.warn('DEMO_MODE is on, but this database has accounts and no demo seed marker: it will not be reset.')
    warned = true
    return 0
  }
  await seedDemo({ now, packsDir: deps.config.packsDir })
  deps.realtime?.disconnectAll()
  return 1
}
