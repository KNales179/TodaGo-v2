import { describe, expect, it } from 'vitest'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'

useTestDb()

async function world() {
  const t = makeTestApp()
  const admin = await seedAccount(t.deps, 'admin')
  const p = await seedAccount(t.deps, 'passenger')
  const d = await seedAccount(t.deps, 'driver')
  return { t, admin, p, d }
}

describe('admin reviews', () => {
  it('discount request becomes pending, admin approves, audit row written', async () => {
    const { t, admin, p } = await world()
    await t.http.post('/v1/me/discount').set(p.auth).send({ kind: 'pwd', validUntil: '2027-06-30' })
    const list = await t.http.get('/v1/admin/reviews?type=discounts').set(admin.auth)
    expect(list.body.items.map((i: { accountId: string }) => i.accountId)).toEqual([p.id])
    const res = await t.http.post(`/v1/admin/discounts/${p.id}`).set(admin.auth).send({ decision: 'approved' })
    expect(res.status).toBe(200)
    expect((await t.http.get('/v1/me').set(p.auth)).body.passenger.discount.status).toBe('approved')
    const audit = await t.http.get('/v1/admin/audit').set(admin.auth)
    expect(audit.body.items[0]).toMatchObject({ actorId: admin.id, action: 'discount.approved', targetType: 'account', targetId: p.id })
  })

  it('deciding a discount that is not pending is a conflict', async () => {
    const { t, admin, p } = await world()
    const res = await t.http.post(`/v1/admin/discounts/${p.id}`).set(admin.auth).send({ decision: 'approved' })
    expect(res.status).toBe(409)
    expect(res.body.error).toBe('conflict')
  })

  it('driver verification approve writes reviewedBy', async () => {
    const { t, admin, d } = await world()
    const pending = await t.http.get('/v1/admin/reviews?type=drivers').set(admin.auth)
    expect(pending.body.items.map((i: { accountId: string }) => i.accountId)).toEqual([d.id])
    const res = await t.http.post(`/v1/admin/drivers/${d.id}/verification`).set(admin.auth).send({ decision: 'approved', note: 'License checked' })
    expect(res.status).toBe(200)
    const me = await t.http.get('/v1/me').set(d.auth)
    expect(me.body.driver.verification).toEqual({ status: 'approved', reviewedBy: admin.id, note: 'License checked' })
  })

  it('an unknown or malformed account id is 404', async () => {
    const { t, admin } = await world()
    expect((await t.http.post('/v1/admin/drivers/0123456789abcdef01234567/verification').set(admin.auth).send({ decision: 'approved' })).status).toBe(404)
    expect((await t.http.post('/v1/admin/drivers/nope/verification').set(admin.auth).send({ decision: 'approved' })).status).toBe(404)
  })

  it('ban applies to an existing access token, and refresh fails', async () => {
    const t = makeTestApp()
    const admin = await seedAccount(t.deps, 'admin')
    await t.http.post('/v1/auth/register').send({ role: 'passenger', email: 'cara@mail.com', password: 'cara-pass-1', name: 'Cara', phone: '09170000001' })
    const { Account } = await import('../../src/modules/accounts/account.model.ts')
    await Account.updateOne({ email: 'cara@mail.com' }, { emailVerified: true })
    const login = (await t.http.post('/v1/auth/login').send({ email: 'cara@mail.com', password: 'cara-pass-1' })).body
    const res = await t.http.post(`/v1/admin/accounts/${login.account.id}/status`).set(admin.auth).send({ status: 'banned', reason: 'Fake bookings' })
    expect(res.status).toBe(200)
    const me = await t.http.get('/v1/me').set('Authorization', `Bearer ${login.accessToken}`)
    expect(me.status).toBe(403)
    expect(me.body.error).toBe('account_banned')
    expect((await t.http.post('/v1/auth/refresh').send({ refreshToken: login.refreshToken })).body.error).toBe('refresh_invalid')
  })

  it('suspend requires until in the future and a reason', async () => {
    const { t, admin, p } = await world()
    const noUntil = await t.http.post(`/v1/admin/accounts/${p.id}/status`).set(admin.auth).send({ status: 'suspended', reason: 'Late cancels' })
    expect(noUntil.body.error).toBe('validation_failed')
    const past = await t.http.post(`/v1/admin/accounts/${p.id}/status`).set(admin.auth).send({ status: 'suspended', until: '2026-01-01', reason: 'Late cancels' })
    expect(past.body.error).toBe('validation_failed')
    const noReason = await t.http.post(`/v1/admin/accounts/${p.id}/status`).set(admin.auth).send({ status: 'banned' })
    expect(noReason.body.error).toBe('validation_failed')
    const ok = await t.http.post(`/v1/admin/accounts/${p.id}/status`).set(admin.auth).send({ status: 'suspended', until: '2027-01-01', reason: 'Late cancels' })
    expect(ok.body.account).toMatchObject({ status: 'suspended', suspendedUntil: '2027-01-01T00:00:00.000Z' })
    const back = await t.http.post(`/v1/admin/accounts/${p.id}/status`).set(admin.auth).send({ status: 'active', reason: 'Appeal accepted' })
    expect(back.body.account).toMatchObject({ status: 'active', suspendedUntil: null })
  })

  it('an admin cannot change another admin, and nobody changes their own status', async () => {
    const { t, admin } = await world()
    const other = await seedAccount(t.deps, 'admin')
    expect((await t.http.post(`/v1/admin/accounts/${other.id}/status`).set(admin.auth).send({ status: 'banned', reason: 'x x x' })).status).toBe(403)
    expect((await t.http.post(`/v1/admin/accounts/${admin.id}/status`).set(admin.auth).send({ status: 'banned', reason: 'x x x' })).status).toBe(403)
    const root = await seedAccount(t.deps, 'superAdmin')
    expect((await t.http.post(`/v1/admin/accounts/${other.id}/status`).set(root.auth).send({ status: 'banned', reason: 'Left the team' })).status).toBe(200)
  })

  it('banning calls the live connection to disconnect the account', async () => {
    const { t, admin, p } = await world()
    const dropped: string[] = []
    t.deps.realtime = { emitToAccount() {}, emitToRole() {}, disconnectAccount: (id) => void dropped.push(id), disconnectAll() {}, isConnected: () => false, close: async () => {} }
    await t.http.post(`/v1/admin/accounts/${p.id}/status`).set(admin.auth).send({ status: 'banned', reason: 'Fake bookings' })
    expect(dropped).toEqual([p.id])
  })

  it('non-admin gets 403 on review routes', async () => {
    const { t, p, d } = await world()
    expect((await t.http.get('/v1/admin/reviews?type=drivers').set(p.auth)).status).toBe(403)
    expect((await t.http.post(`/v1/admin/drivers/${d.id}/verification`).set(d.auth).send({ decision: 'approved' })).status).toBe(403)
    expect((await t.http.get('/v1/admin/audit').set(d.auth)).status).toBe(403)
  })
})
