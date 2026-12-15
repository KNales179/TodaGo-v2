// Stage 5 final review fixes (API).
import { describe, expect, it } from 'vitest'
import { Account, type AccountDoc } from '../../src/modules/accounts/account.model.ts'
import { PassengerProfile } from '../../src/modules/accounts/profiles.model.ts'
import { withSuperAdminGuard } from '../../src/modules/accounts/admins.service.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'

useTestDb()

describe('review fix: the last active super admin is kept on every route', () => {
  it('undoes a restriction that left no active super admin (two bans landing together)', async () => {
    const t = makeTestApp()
    const a = await seedAccount(t.deps, 'superAdmin')
    const b = await seedAccount(t.deps, 'superAdmin')
    const target = (await Account.findById(b.id).lean<AccountDoc>())!
    // While this call bans B, the other super admin's call bans A.
    const res = withSuperAdminGuard(target, 'banned', async () => {
      await Account.updateOne({ _id: b.id }, { status: 'banned', statusReason: 'x' })
      await Account.updateOne({ _id: a.id }, { status: 'banned', statusReason: 'y' })
    })
    await expect(res).rejects.toMatchObject({ status: 409, code: 'last_super_admin' })
    expect((await Account.findById(b.id).lean())!.status).toBe('active')
    expect(await Account.countDocuments({ roles: 'superAdmin', status: 'active' })).toBe(1)
  })

  it('the status route refuses to ban the only other active super admin when none would remain', async () => {
    const t = makeTestApp()
    const a = await seedAccount(t.deps, 'superAdmin')
    const b = await seedAccount(t.deps, 'superAdmin')
    // A is the caller; make B the only one counted besides A, then take A out of the count as the race would.
    const target = (await Account.findById(b.id).lean<AccountDoc>())!
    await expect(
      withSuperAdminGuard(target, 'suspended', async () => {
        await Account.updateOne({ _id: a.id }, { status: 'banned' })
        await Account.updateOne({ _id: b.id }, { status: 'suspended' })
      }),
    ).rejects.toMatchObject({ code: 'last_super_admin' })
    // A normal ban through the route still works while another super admin stays active.
    await Account.updateOne({ _id: a.id }, { status: 'active' })
    const ok = await t.http.post(`/v1/admin/accounts/${b.id}/status`).set(a.auth).send({ status: 'banned', reason: 'Left the team' })
    expect(ok.status).toBe(200)
  })

  it('the status route goes through the guard', async () => {
    const src = await import('node:fs').then((fs) => fs.readFileSync(new URL('../../src/modules/accounts/review.routes.ts', import.meta.url), 'utf8'))
    expect(src).toContain('withSuperAdminGuard(')
  })
})

describe('review fix: phone search in the local format', () => {
  it('"0917…" finds "+63917…"', async () => {
    const t = makeTestApp()
    const admin = await seedAccount(t.deps, 'admin')
    const p = await seedAccount(t.deps, 'passenger')
    await PassengerProfile.updateOne({ accountId: p.id }, { phone: '+639175551234' })
    const res = await t.http.get('/v1/admin/accounts?q=09175551234').set(admin.auth)
    expect(res.body.items.map((r: { id: string }) => r.id)).toEqual([p.id])
  })
})
