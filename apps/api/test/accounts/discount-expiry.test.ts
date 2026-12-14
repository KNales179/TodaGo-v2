import { describe, expect, it } from 'vitest'
import { runSweep } from '../../src/lib/sweep.ts'
import { PassengerProfile } from '../../src/modules/accounts/profiles.model.ts'
import { Notification } from '../../src/modules/notifications/notification.model.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'

useTestDb()

const approved = (validUntil: string) => ({ discount: { kind: 'student', status: 'approved', validUntil: new Date(validUntil) } })

describe('discount expiry', () => {
  it('runs once per Lucena day', async () => {
    const t = makeTestApp() // Monday 2026-12-14 16:00 Lucena
    const a = await seedAccount(t.deps, 'passenger')
    const b = await seedAccount(t.deps, 'passenger')
    const c = await seedAccount(t.deps, 'passenger')
    await PassengerProfile.updateOne({ accountId: a.id }, approved('2026-12-14T07:00:00Z'))
    await PassengerProfile.updateOne({ accountId: c.id }, approved('2027-06-01T00:00:00Z'))
    expect((await runSweep(t.deps)).discountExpiry).toBe(1)
    expect((await PassengerProfile.findOne({ accountId: a.id }).lean())!.discount!.status).toBe('none')
    expect((await PassengerProfile.findOne({ accountId: c.id }).lean())!.discount!.status).toBe('approved')
    expect(await Notification.countDocuments({ accountId: a.id, kind: 'discount_expired' })).toBe(1)

    // Another one lapses later the same day: it waits for tomorrow's run.
    await PassengerProfile.updateOne({ accountId: b.id }, approved('2026-12-14T09:00:00Z'))
    t.deps.clock.at = new Date('2026-12-14T15:00:00Z') // 23:00 Lucena
    expect((await runSweep(t.deps)).discountExpiry).toBe(0)
    t.deps.clock.at = new Date('2026-12-14T16:05:00Z') // 00:05 Tuesday Lucena
    expect((await runSweep(t.deps)).discountExpiry).toBe(1)
    expect((await PassengerProfile.findOne({ accountId: b.id }).lean())!.discount!.status).toBe('none')
  })

  it('two sweeps at once expire once', async () => {
    const t = makeTestApp()
    const a = await seedAccount(t.deps, 'passenger')
    await PassengerProfile.updateOne({ accountId: a.id }, approved('2026-12-14T07:00:00Z'))
    const [x, y] = await Promise.all([runSweep(t.deps), runSweep(t.deps)])
    expect(x.discountExpiry + y.discountExpiry).toBe(1)
    expect(await Notification.countDocuments({ accountId: a.id, kind: 'discount_expired' })).toBe(1)
  })
})
