import { describe, expect, it } from 'vitest'
import { hashPassword } from '../../src/lib/password.ts'
import { signAccess } from '../../src/lib/tokens.ts'
import { Account } from '../../src/modules/accounts/account.model.ts'
import { Notification } from '../../src/modules/notifications/notification.model.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'

useTestDb()

const PASSWORD = 'secret-pass-9'

async function world() {
  const t = makeTestApp()
  const admin = await seedAccount(t.deps, 'admin')
  const p = await seedAccount(t.deps, 'passenger')
  await Account.updateOne({ _id: p.id }, { passwordHash: await hashPassword(PASSWORD) })
  await t.http.post(`/v1/admin/accounts/${p.id}/status`).set(admin.auth).send({ status: 'banned', reason: 'Fake bookings' }).expect(200)
  const login = () => t.http.post('/v1/auth/login').send({ email: p.email, password: PASSWORD })
  return { t, admin, p, login }
}

describe('appeals', () => {
  it('a banned login answers with the reason and an appeal token, and no tokens', async () => {
    const w = await world()
    const res = await w.login()
    expect(res.status).toBe(403)
    expect(res.body).toMatchObject({ error: 'account_banned', reason: 'Fake bookings', appealToken: expect.any(String) })
    expect(res.body.accessToken).toBeUndefined()
    const wrong = await w.t.http.post('/v1/auth/login').send({ email: w.p.email, password: 'wrong-password-1' })
    expect(wrong.status).toBe(401)
    expect(wrong.body.appealToken).toBeUndefined()
  })

  it('a suspended login carries until', async () => {
    const t = makeTestApp()
    const admin = await seedAccount(t.deps, 'admin')
    const d = await seedAccount(t.deps, 'driver')
    await Account.updateOne({ _id: d.id }, { passwordHash: await hashPassword(PASSWORD) })
    const until = new Date(t.deps.now().getTime() + 3 * 86_400_000).toISOString()
    await t.http.post(`/v1/admin/accounts/${d.id}/status`).set(admin.auth).send({ status: 'suspended', until, reason: 'Late cancels' }).expect(200)
    const res = await t.http.post('/v1/auth/login').send({ email: d.email, password: PASSWORD })
    expect(res.body).toMatchObject({ error: 'account_suspended', until, reason: 'Late cancels', appealToken: expect.any(String) })
  })

  it('file and read an appeal with the token; one pending at a time', async () => {
    const w = await world()
    const { appealToken } = (await w.login()).body
    const filed = await w.t.http.post('/v1/appeals').send({ appealToken, text: 'I did not make those bookings, my phone was stolen.' })
    expect(filed.status).toBe(201)
    expect(filed.body.appeal).toMatchObject({ status: 'pending', type: 'ban', role: 'passenger', restrictionReason: 'Fake bookings' })
    const again = await w.t.http.post('/v1/appeals').send({ appealToken, text: 'Please look at my appeal again.' })
    expect(again.status).toBe(409)
    expect(again.body.error).toBe('appeal_pending')
    const status = await w.t.http.post('/v1/appeals/status').send({ appealToken })
    expect(status.body.appeal.id).toBe(filed.body.appeal.id)
    expect((await w.t.http.post('/v1/appeals').send({ appealToken, text: 'short' })).status).toBe(400)
  })

  it('approving reactivates the account and notifies; an active account cannot appeal', async () => {
    const w = await world()
    const { appealToken } = (await w.login()).body
    const id = (await w.t.http.post('/v1/appeals').send({ appealToken, text: 'My phone was stolen that week.' })).body.appeal.id
    const list = await w.t.http.get('/v1/admin/appeals?status=pending').set(w.admin.auth)
    expect(list.body.items.map((a: { id: string }) => a.id)).toEqual([id])
    const decided = await w.t.http.post(`/v1/admin/appeals/${id}/decision`).set(w.admin.auth).send({ decision: 'approved', note: 'Police report seen' })
    expect(decided.status).toBe(200)
    expect((await Account.findById(w.p.id).lean())).toMatchObject({ status: 'active', statusReason: null })
    expect(await Notification.countDocuments({ accountId: w.p.id, kind: 'appeal_decided' })).toBe(1)
    expect((await w.t.http.post(`/v1/admin/appeals/${id}/decision`).set(w.admin.auth).send({ decision: 'rejected' })).status).toBe(409)
    const late = await w.t.http.post('/v1/appeals').send({ appealToken, text: 'Another appeal after approval.' })
    expect(late.status).toBe(409)
    expect(late.body.error).toBe('not_restricted')
    expect((await w.login()).status).toBe(200)
  })

  it('an admin account gets no appeal token', async () => {
    const t = makeTestApp()
    const sa = await seedAccount(t.deps, 'superAdmin')
    const admin = await seedAccount(t.deps, 'admin')
    await Account.updateOne({ _id: admin.id }, { passwordHash: await hashPassword(PASSWORD) })
    await t.http.post(`/v1/admin/accounts/${admin.id}/status`).set(sa.auth).send({ status: 'banned', reason: 'Left the team' }).expect(200)
    const res = await t.http.post('/v1/auth/login').send({ email: admin.email, password: PASSWORD })
    expect(res.status).toBe(403)
    expect(res.body.appealToken).toBeUndefined()
  })

  it('an access token is not an appeal token', async () => {
    const w = await world()
    const access = await signAccess(w.t.deps.config, w.p.id, ['passenger'], w.t.deps.now())
    const res = await w.t.http.post('/v1/appeals').send({ appealToken: access, text: 'Trying with the wrong token.' })
    expect(res.status).toBe(401)
    expect(res.body.error).toBe('unauthenticated')
  })
})
