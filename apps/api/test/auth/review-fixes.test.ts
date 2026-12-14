// Regression tests for the stage 2 final review's important findings.
import { describe, expect, it } from 'vitest'
import { sha256 } from '../../src/lib/tokens.ts'
import { Account } from '../../src/modules/accounts/account.model.ts'
import { RefreshToken } from '../../src/modules/auth/token.models.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { lastCode, makeTestApp, PASSENGER } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'

useTestDb()

async function verifiedLogin(t: ReturnType<typeof makeTestApp>) {
  await t.http.post('/v1/auth/register').send(PASSENGER)
  await Account.updateOne({ email: PASSENGER.email }, { emailVerified: true })
  return (await t.http.post('/v1/auth/login').send({ email: PASSENGER.email, password: PASSENGER.password })).body
}

describe('review fixes', () => {
  // The loser of a double tap revokes the family before the winner's new token is written.
  it('a token issued into a family that was already revoked does not work', async () => {
    const t = makeTestApp()
    const { refreshToken: a } = await verifiedLogin(t)
    const { refreshToken: b } = (await t.http.post('/v1/auth/refresh').send({ refreshToken: a })).body
    await RefreshToken.updateOne({ hash: sha256(a) }, { revokedAt: new Date() })
    const res = await t.http.post('/v1/auth/refresh').send({ refreshToken: b })
    expect(res.status).toBe(401)
  })

  it('a double refresh at the same moment leaves no live token', async () => {
    const t = makeTestApp()
    const { refreshToken } = await verifiedLogin(t)
    const results = await Promise.all([t.http.post('/v1/auth/refresh').send({ refreshToken }), t.http.post('/v1/auth/refresh').send({ refreshToken })])
    for (const r of results.filter((r) => r.status === 200)) expect((await t.http.post('/v1/auth/refresh').send({ refreshToken: r.body.refreshToken })).status).toBe(401)
  })

  it('parallel wrong codes get at most 5 checks', async () => {
    const t = makeTestApp()
    await t.http.post('/v1/auth/register').send(PASSENGER)
    const right = lastCode(t.deps.mailer.sent, PASSENGER.email)
    const wrong = right === '000000' ? '111111' : '000000'
    const answers = await Promise.all(Array.from({ length: 9 }, () => t.http.post('/v1/auth/verify-email').send({ email: PASSENGER.email, code: wrong })))
    expect(answers.filter((r) => r.body.error === 'bad_code').length).toBeLessThanOrEqual(5)
    expect((await t.http.post('/v1/auth/verify-email').send({ email: PASSENGER.email, code: right })).body.error).toBe('too_many_tries')
  })

  it('a right code on the 5th try still works', async () => {
    const t = makeTestApp()
    await t.http.post('/v1/auth/register').send(PASSENGER)
    const right = lastCode(t.deps.mailer.sent, PASSENGER.email)
    const wrong = right === '000000' ? '111111' : '000000'
    for (let i = 0; i < 4; i++) await t.http.post('/v1/auth/verify-email').send({ email: PASSENGER.email, code: wrong })
    expect((await t.http.post('/v1/auth/verify-email').send({ email: PASSENGER.email, code: right })).status).toBe(200)
  })

  it('IPv6 addresses in one /56 share a login limit', async () => {
    const t = makeTestApp({ rateLimit: true })
    for (let i = 1; i <= 10; i++)
      await t.http.post('/v1/auth/login').set('X-Forwarded-For', `2001:db8:0:${i}::1`).send({ email: PASSENGER.email, password: 'wrong-pass-1' })
    const res = await t.http.post('/v1/auth/login').set('X-Forwarded-For', '2001:db8:0:ff::1').send({ email: PASSENGER.email, password: 'wrong-pass-1' })
    expect(res.status).toBe(429)
  })

  it('creating an admin writes an audit row', async () => {
    const t = makeTestApp()
    const root = await seedAccount(t.deps, 'superAdmin')
    const made = await t.http.post('/v1/admin/admins').set(root.auth).send({ email: 'ops@todago.test', password: 'admin-secret-1', name: 'Ops' })
    const audit = (await t.http.get('/v1/admin/audit').set(root.auth)).body.items
    expect(audit[0]).toMatchObject({ actorId: root.id, action: 'admin.created', targetType: 'account', targetId: made.body.account.id })
  })

  it('an admin invite writes an audit row', async () => {
    const t = makeTestApp()
    const admin = await seedAccount(t.deps, 'admin')
    const toda = (await t.http.post('/v1/admin/todas').set(admin.auth).send({ name: 'A TODA', terminal: [121.6, 13.93] })).body.toda
    const d = await seedAccount(t.deps, 'driver')
    await t.http.post(`/v1/todas/${toda.id}/invites`).set(admin.auth).send({ driverAccountId: d.id })
    const audit = (await t.http.get('/v1/admin/audit').set(admin.auth)).body.items
    expect(audit[0]).toMatchObject({ actorId: admin.id, action: 'toda.invite', targetType: 'toda', targetId: toda.id, details: { driverAccountId: d.id } })
  })

  it('sign-up still succeeds when the email cannot be sent, and resend works at once', async () => {
    const t = makeTestApp()
    const realSend = t.deps.mailer.send
    t.deps.mailer.send = async () => {
      throw new Error('brevo: HTTP 429')
    }
    const res = await t.http.post('/v1/auth/register').send(PASSENGER)
    expect(res.status).toBe(201)
    expect(res.body.codeSent).toBe(false)
    t.deps.mailer.send = realSend
    expect((await t.http.post('/v1/auth/resend-code').send({ email: PASSENGER.email })).status).toBe(200)
    expect(lastCode(t.deps.mailer.sent, PASSENGER.email)).toMatch(/^\d{6}$/)
  })
})
