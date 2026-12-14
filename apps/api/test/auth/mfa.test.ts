import { describe, expect, it } from 'vitest'
import { totpCode } from '../../src/lib/totp.ts'
import { createSuperAdmin } from '../../src/modules/accounts/admins.service.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'

useTestDb()

const SUPER = { email: 'root@todago.test', password: 'super-secret-1' }

async function setup() {
  const t = makeTestApp()
  await createSuperAdmin(SUPER.email, SUPER.password)
  return t
}

/** Logs the super admin in through setup (first time) or verify, returning the tokens. */
async function signIn(t: Awaited<ReturnType<typeof setup>>, who = SUPER) {
  const first = await t.http.post('/v1/auth/login').send(who)
  const secret: string = first.body.secret ?? (await import('../../src/modules/accounts/account.model.ts')).Account.findOne({ email: who.email }).then((a) => a!.totpSecret!)
  const code = totpCode(await secret, t.deps.now())
  return (await t.http.post('/v1/auth/mfa').send({ mfaToken: first.body.mfaToken, code })).body
}

describe('admin two-step login', () => {
  it('admin login asks for setup, then a valid TOTP enrols and returns tokens', async () => {
    const t = await setup()
    const first = await t.http.post('/v1/auth/login').send(SUPER)
    expect(first.status).toBe(200)
    expect(first.body).toMatchObject({ mfa: 'setup' })
    expect(first.body.secret).toMatch(/^[A-Z2-7]{32}$/)
    expect(first.body.otpauthUrl).toContain('issuer=TODA-GO')
    expect(first.body.accessToken).toBeUndefined()
    const res = await t.http.post('/v1/auth/mfa').send({ mfaToken: first.body.mfaToken, code: totpCode(first.body.secret, t.deps.now()) })
    expect(res.status).toBe(200)
    expect(res.body.account.roles).toEqual(['superAdmin'])
    expect(typeof res.body.accessToken).toBe('string')
  })

  it('second login asks verify, without a new secret', async () => {
    const t = await setup()
    await signIn(t)
    const again = await t.http.post('/v1/auth/login').send(SUPER)
    expect(again.body.mfa).toBe('verify')
    expect(again.body.secret).toBeUndefined()
  })

  it('wrong code gives 401 mfa_invalid and does not enrol', async () => {
    const t = await setup()
    const first = await t.http.post('/v1/auth/login').send(SUPER)
    const res = await t.http.post('/v1/auth/mfa').send({ mfaToken: first.body.mfaToken, code: '000000' === totpCode(first.body.secret, t.deps.now()) ? '111111' : '000000' })
    expect(res.status).toBe(401)
    expect(res.body.error).toBe('mfa_invalid')
    expect((await t.http.post('/v1/auth/login').send(SUPER)).body.mfa).toBe('setup')
  })

  it('expired mfaToken (6 min later) gives mfa_invalid', async () => {
    const t = await setup()
    const first = await t.http.post('/v1/auth/login').send(SUPER)
    t.deps.clock.at = new Date(t.deps.clock.at.getTime() + 6 * 60_000)
    const res = await t.http.post('/v1/auth/mfa').send({ mfaToken: first.body.mfaToken, code: totpCode(first.body.secret, t.deps.now()) })
    expect(res.body.error).toBe('mfa_invalid')
  })

  it('an access token is not accepted as mfaToken', async () => {
    const t = await setup()
    const tokens = await signIn(t)
    const res = await t.http.post('/v1/auth/mfa').send({ mfaToken: tokens.accessToken, code: '123456' })
    expect(res.body.error).toBe('mfa_invalid')
  })

  it('only superAdmin creates admins; the new admin then signs in with two steps', async () => {
    const t = await setup()
    const root = await signIn(t)
    const body = { email: 'ops@todago.test', password: 'admin-secret-1', name: 'Ops' }
    const made = await t.http.post('/v1/admin/admins').set('Authorization', `Bearer ${root.accessToken}`).send(body)
    expect(made.status).toBe(201)
    expect(made.body.account).toMatchObject({ email: 'ops@todago.test', roles: ['admin'], emailVerified: true })
    const ops = await signIn(t, { email: body.email, password: body.password })
    const denied = await t.http.post('/v1/admin/admins').set('Authorization', `Bearer ${ops.accessToken}`).send({ ...body, email: 'x@todago.test' })
    expect(denied.status).toBe(403)
    expect(denied.body.error).toBe('forbidden')
  })

  it('createSuperAdmin twice for the same email gives email_taken', async () => {
    await setup()
    await expect(createSuperAdmin(SUPER.email, SUPER.password)).rejects.toThrow('email_taken')
  })

  it('a banned admin cannot finish the second step', async () => {
    const t = await setup()
    const first = await t.http.post('/v1/auth/login').send(SUPER)
    const { Account } = await import('../../src/modules/accounts/account.model.ts')
    await Account.updateOne({ email: SUPER.email }, { status: 'banned' })
    const res = await t.http.post('/v1/auth/mfa').send({ mfaToken: first.body.mfaToken, code: totpCode(first.body.secret, t.deps.now()) })
    expect(res.body.error).toBe('account_banned')
  })

  it('rate limits the second step after 10 tries', async () => {
    const t = makeTestApp({ rateLimit: true })
    await createSuperAdmin(SUPER.email, SUPER.password)
    const first = await t.http.post('/v1/auth/login').send(SUPER)
    for (let i = 0; i < 10; i++) await t.http.post('/v1/auth/mfa').send({ mfaToken: first.body.mfaToken, code: '000000' })
    const res = await t.http.post('/v1/auth/mfa').send({ mfaToken: first.body.mfaToken, code: totpCode(first.body.secret, t.deps.now()) })
    expect(res.status).toBe(429)
  })
})
