import { describe, expect, it } from 'vitest'
import { Account } from '../../src/modules/accounts/account.model.ts'
import { DriverProfile } from '../../src/modules/accounts/profiles.model.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp, PASSENGER } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'

useTestDb()

describe('/v1/me', () => {
  it('me returns account and passenger profile', async () => {
    const t = makeTestApp()
    const p = await seedAccount(t.deps, 'passenger')
    const res = await t.http.get('/v1/me').set(p.auth)
    expect(res.status).toBe(200)
    expect(res.body.account.email).toBe(p.email)
    expect(res.body.passenger).toMatchObject({ name: expect.any(String), phone: '+639170000000', discount: { kind: null, status: 'none', validUntil: null } })
    expect(res.body.driver).toBeUndefined()
    expect(res.body.passenger.accountId).toBeUndefined()
  })

  it('me works before the email is verified', async () => {
    const t = makeTestApp()
    const reg = await t.http.post('/v1/auth/register').send(PASSENGER)
    const { signAccess } = await import('../../src/lib/tokens.ts')
    const token = await signAccess(t.deps.config, reg.body.account.id, ['passenger'], t.deps.now())
    const res = await t.http.get('/v1/me').set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(200)
    expect(res.body.account.emailVerified).toBe(false)
  })

  it('me returns a driver profile with verification and payout', async () => {
    const t = makeTestApp()
    const d = await seedAccount(t.deps, 'driver')
    const res = await t.http.get('/v1/me').set(d.auth)
    expect(res.body.driver).toMatchObject({ plate: expect.any(String), capacity: 4, todaId: null, isPresident: false, verification: { status: 'pending' }, payout: { gcashNumber: null } })
  })

  it('me patch updates allowed fields and normalises the phone', async () => {
    const t = makeTestApp()
    const p = await seedAccount(t.deps, 'passenger')
    const res = await t.http.patch('/v1/me').set(p.auth).send({ name: 'Ana C.', phone: '09991112222', emergencyContact: { name: 'Mama', phone: '09170001111' } })
    expect(res.status).toBe(200)
    expect(res.body.passenger).toMatchObject({ name: 'Ana C.', phone: '+639991112222', emergencyContact: { name: 'Mama', phone: '+639170001111' } })
  })

  it('me patch ignores protected fields', async () => {
    const t = makeTestApp()
    const d = await seedAccount(t.deps, 'driver')
    const res = await t.http
      .patch('/v1/me')
      .set(d.auth)
      .send({ roles: ['admin'], status: 'active', emailVerified: false, isPresident: true, verification: { status: 'approved' }, todaId: '0123456789abcdef01234567', trikeColor: 'green' })
    expect(res.status).toBe(200)
    const account = await Account.findById(d.id).lean()
    const driver = await DriverProfile.findOne({ accountId: d.id }).lean()
    expect(account!.roles).toEqual(['driver'])
    expect(account!.emailVerified).toBe(true)
    expect(driver!.isPresident).toBe(false)
    expect(driver!.verification!.status).toBe('pending')
    expect(driver!.todaId).toBeNull()
    expect(driver!.trikeColor).toBe('green')
  })

  it('PATCH /v1/me no longer changes the GCash number (stage 3: it needs an email code)', async () => {
    const t = makeTestApp()
    const d = await seedAccount(t.deps, 'driver')
    const res = await t.http.patch('/v1/me').set(d.auth).send({ payout: { gcashNumber: '09175550000' } })
    expect(res.status).toBe(400)
    expect(res.body.error).toBe('validation_failed')
  })

  it('discount request becomes pending', async () => {
    const t = makeTestApp()
    const p = await seedAccount(t.deps, 'passenger')
    const res = await t.http.post('/v1/me/discount').set(p.auth).send({ kind: 'student', validUntil: '2027-06-30' })
    expect(res.status).toBe(200)
    expect(res.body.passenger.discount).toMatchObject({ kind: 'student', status: 'pending' })
  })

  it('discount with validUntil in the past is validation_failed', async () => {
    const t = makeTestApp()
    const p = await seedAccount(t.deps, 'passenger')
    const res = await t.http.post('/v1/me/discount').set(p.auth).send({ kind: 'senior', validUntil: '2026-01-01' })
    expect(res.status).toBe(400)
    expect(res.body.error).toBe('validation_failed')
  })

  it('a driver cannot request a passenger discount', async () => {
    const t = makeTestApp()
    const d = await seedAccount(t.deps, 'driver')
    expect((await t.http.post('/v1/me/discount').set(d.auth).send({ kind: 'senior', validUntil: '2027-01-01' })).status).toBe(403)
  })
})
