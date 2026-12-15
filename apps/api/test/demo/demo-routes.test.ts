import { beforeEach, describe, expect, it } from 'vitest'
import { Account } from '../../src/modules/accounts/account.model.ts'
import { DEMO_LOGINS, DEMO_PASSWORD } from '../../src/modules/demo/logins.ts'
import { seedDemo } from '../../src/modules/demo/seed.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'

useTestDb()
const on = makeTestApp({ demoMode: true })
const off = makeTestApp({ demoMode: false })
const email = (role: string) => DEMO_LOGINS.find((l) => l.role === role)!.email
const idOf = async (role: string) => String((await Account.findOne({ demo: role }).lean())!._id)

beforeEach(() => seedDemo({ now: on.deps.now(), packsDir: on.deps.config.packsDir }))

describe('GET /v1/demo', () => {
  it('lists the four logins in demo mode', async () => {
    const res = await on.http.get('/v1/demo')
    expect(res.status).toBe(200)
    expect(res.body.logins.map((l: { role: string }) => l.role)).toEqual(['passenger', 'driver', 'president', 'admin'])
    expect(res.body.logins[0]).toMatchObject({ email: email('passenger'), password: DEMO_PASSWORD })
  })
  it('is not there otherwise', async () => {
    expect((await off.http.get('/v1/demo')).status).toBe(404)
  })
})

describe('protected demo logins', () => {
  it('refuses status, verification, discount and removal with demo_locked', async () => {
    const sup = await seedAccount(on.deps, 'superAdmin')
    const calls = [
      on.http.post(`/v1/admin/accounts/${await idOf('passenger')}/status`).set(sup.auth).send({ status: 'banned', reason: 'Testing the lock' }),
      on.http.post(`/v1/admin/drivers/${await idOf('driver')}/verification`).set(sup.auth).send({ decision: 'rejected' }),
      on.http.post(`/v1/admin/discounts/${await idOf('passenger')}`).set(sup.auth).send({ decision: 'rejected' }),
      on.http.delete(`/v1/admin/admins/${await idOf('admin')}`).set(sup.auth),
    ]
    for (const res of await Promise.all(calls)) expect([res.status, res.body.error]).toEqual([403, 'demo_locked'])
    expect((await Account.findOne({ demo: 'passenger' }).lean())!.status).toBe('active')
  })
  it('answers forgot-password quietly and sends nothing', async () => {
    const res = await on.http.post('/v1/auth/forgot-password').send({ email: email('passenger') })
    expect(res.status).toBe(200)
    expect(res.body.demoCode).toBeUndefined()
    expect(on.deps.mailer.sent).toHaveLength(0)
  })
  it('still lets an admin act on sample accounts', async () => {
    const sup = await seedAccount(on.deps, 'superAdmin')
    const pending = await on.http.get('/v1/admin/reviews?type=drivers').set(sup.auth)
    const res = await on.http.post(`/v1/admin/drivers/${pending.body.items[0].accountId}/verification`).set(sup.auth).send({ decision: 'approved' })
    expect(res.status).toBe(200)
  })
})

describe('demo flags', () => {
  it('marks the demo logins in /v1/me', async () => {
    const login = await on.http.post('/v1/auth/login').send({ email: email('passenger'), password: DEMO_PASSWORD })
    const me = await on.http.get('/v1/me').set({ Authorization: `Bearer ${login.body.accessToken}` })
    expect(me.body.account.demo).toBe(true)
    const other = await seedAccount(on.deps, 'passenger')
    expect((await on.http.get('/v1/me').set(other.auth)).body.account.demo).toBe(false)
  })
  it('shows the admin code only in demo mode', async () => {
    const res = await off.http.post('/v1/auth/login').send({ email: email('admin'), password: DEMO_PASSWORD })
    expect(res.body.mfa).toBe('verify')
    expect(res.body.demoCode).toBeUndefined()
  })
})
