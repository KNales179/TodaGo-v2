import { describe, expect, it } from 'vitest'
import { AuditLog } from '../../src/lib/audit.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'

useTestDb()

const day = (segs: { start: string; end: string; allowed: string }[] = []) => segs
const SCHEDULE = {
  days: {
    monday: day([{ start: '06:00', end: '12:00', allowed: 'yellow' }, { start: '12:00', end: '24:00', allowed: 'green' }]),
    tuesday: day(),
    wednesday: day(),
    thursday: day(),
    friday: day(),
    saturday: day([{ start: '00:00', end: '24:00', allowed: 'both' }]),
    sunday: day(),
  },
}

describe('trike colour-day schedule', () => {
  it('admin replaces the schedule and it is audited', async () => {
    const t = makeTestApp()
    const admin = await seedAccount(t.deps, 'admin')
    const put = await t.http.put('/v1/admin/schedule').set(admin.auth).send(SCHEDULE)
    expect(put.status).toBe(200)
    expect(put.body.schedule).toEqual(SCHEDULE)
    expect(await AuditLog.countDocuments({ action: 'schedule.updated' })).toBe(1)
    const got = await t.http.get('/v1/admin/schedule').set(admin.auth)
    expect(got.body.schedule).toEqual(SCHEDULE)
  })

  it('a bad segment is refused', async () => {
    const t = makeTestApp()
    const admin = await seedAccount(t.deps, 'admin')
    const bad = (seg: object) => ({ days: { ...SCHEDULE.days, monday: [seg] } })
    for (const seg of [
      { start: '25:00', end: '26:00', allowed: 'both' },
      { start: '10:00', end: '09:00', allowed: 'both' },
      { start: '10:00', end: '10:00', allowed: 'both' },
      { start: '10:00', end: '11:00', allowed: 'blue' },
    ]) {
      const res = await t.http.put('/v1/admin/schedule').set(admin.auth).send(bad(seg))
      expect(res.status, JSON.stringify(seg)).toBe(400)
      expect(res.body.error).toBe('validation_failed')
    }
  })

  it('the TODA pack carries the schedule and its version goes up', async () => {
    const t = makeTestApp()
    const admin = await seedAccount(t.deps, 'admin')
    const before = (await t.http.get('/v1/todas/pack')).body
    expect(before.schedule).toBeNull()
    await t.http.put('/v1/admin/schedule').set(admin.auth).send(SCHEDULE)
    const after = (await t.http.get('/v1/todas/pack')).body
    expect(after.version).toBe(before.version + 1)
    expect(after.schedule).toEqual(SCHEDULE)
  })
})
