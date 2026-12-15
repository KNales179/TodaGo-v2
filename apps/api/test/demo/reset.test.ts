import { beforeEach, describe, expect, it } from 'vitest'
import { Account } from '../../src/modules/accounts/account.model.ts'
import { DemoMeta } from '../../src/modules/demo/demo-meta.model.ts'
import { demoReset } from '../../src/modules/demo/reset.ts'
import { seedDemo } from '../../src/modules/demo/seed.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'
import { fakeRealtime } from '../helpers/realtime.ts'

useTestDb()
const { deps } = makeTestApp({ demoMode: true })
const rt = fakeRealtime()
deps.realtime = rt
const visitor = () => Account.exists({ email: 'visitor@mail.com' })

beforeEach(() => {
  rt.dropped.all = 0
  deps.clock.at = new Date('2026-12-14T08:00:00Z') // 16:00 in Lucena
})

describe('nightly demo reset', () => {
  it('reseeds at 03:00 Lucena time, once a day', async () => {
    await seedDemo({ now: deps.now(), packsDir: deps.config.packsDir })
    await Account.create({ email: 'visitor@mail.com', passwordHash: 'x', roles: ['passenger'] })
    deps.clock.at = new Date('2026-12-14T18:59:00Z') // 02:59 on the 15th
    expect(await demoReset(deps)).toBe(0)
    expect(await visitor()).toBeTruthy()
    deps.clock.at = new Date('2026-12-14T19:00:00Z') // 03:00
    expect(await demoReset(deps)).toBe(1)
    expect(await visitor()).toBeNull()
    expect(await Account.countDocuments({ demo: { $ne: null } })).toBe(4)
    expect(rt.dropped.all).toBe(1)
    deps.clock.at = new Date('2026-12-14T23:00:00Z')
    expect(await demoReset(deps)).toBe(0)
  })

  it('seeds an empty database', async () => {
    expect(await demoReset(deps)).toBe(1)
    expect(await Account.countDocuments({ demo: { $ne: null } })).toBe(4)
  })

  it('never touches a database with real accounts and no seed marker', async () => {
    await Account.create({ email: 'visitor@mail.com', passwordHash: 'x', roles: ['passenger'] })
    deps.clock.at = new Date('2026-12-15T19:00:00Z')
    expect(await demoReset(deps)).toBe(0)
    expect(await visitor()).toBeTruthy()
    expect(await DemoMeta.countDocuments()).toBe(0)
  })

  it('does nothing outside demo mode', async () => {
    const off = makeTestApp({ demoMode: false }).deps
    expect(await demoReset(off)).toBe(0)
    expect(await Account.countDocuments()).toBe(0)
  })
})
