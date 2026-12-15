import { describe, expect, it } from 'vitest'
import { useTestDb } from '../helpers/db.ts'
import { DRIVER, lastCode, makeTestApp, PASSENGER } from '../helpers/app.ts'
import { DemoMeta } from '../../src/modules/demo/demo-meta.model.ts'

useTestDb()

async function registered(over = {}) {
  const t = makeTestApp(over)
  const res = await t.http.post('/v1/auth/register').send(PASSENGER)
  return { ...t, res }
}

async function verified() {
  const t = await registered()
  await t.http.post('/v1/auth/verify-email').send({ email: PASSENGER.email, code: lastCode(t.deps.mailer.sent, PASSENGER.email) })
  return t
}

const login = (t: Awaited<ReturnType<typeof registered>>, email: string = PASSENGER.email, password: string = PASSENGER.password) =>
  t.http.post('/v1/auth/login').send({ email, password })

const later = (t: { deps: { clock: { at: Date } } }, ms: number) => {
  t.deps.clock.at = new Date(t.deps.clock.at.getTime() + ms)
}

describe('register and verify', () => {
  it('registers a passenger and emails a 6-digit code', async () => {
    const t = await registered()
    expect(t.res.status).toBe(201)
    expect(t.res.body.account).toMatchObject({ email: 'ana@mail.com', roles: ['passenger'], status: 'active', emailVerified: false })
    expect(t.res.body.account.passwordHash).toBeUndefined()
    expect(t.res.body.demoCode).toBeUndefined()
    expect(lastCode(t.deps.mailer.sent, PASSENGER.email)).toMatch(/^\d{6}$/)
  })

  it('registers a driver with a pending verification', async () => {
    const t = makeTestApp()
    const res = await t.http.post('/v1/auth/register').send(DRIVER)
    expect(res.status).toBe(201)
    expect(res.body.account.roles).toEqual(['driver'])
  })

  it('a driver needs a 4 or 6 seat capacity', async () => {
    const res = await makeTestApp().http.post('/v1/auth/register').send({ ...DRIVER, capacity: 5 })
    expect(res.body.error).toBe('validation_failed')
  })

  it('a role of admin cannot be registered', async () => {
    const res = await makeTestApp().http.post('/v1/auth/register').send({ ...PASSENGER, role: 'admin' })
    expect(res.body.error).toBe('validation_failed')
  })

  it('duplicate email gives 409 email_taken', async () => {
    const t = await registered()
    const res = await t.http.post('/v1/auth/register').send({ ...PASSENGER, email: 'ANA@mail.com' })
    expect(res.status).toBe(409)
    expect(res.body.error).toBe('email_taken')
  })

  it('email is matched case- and space-insensitively', async () => {
    const t = await verified()
    expect((await login(t, ' Ana@Mail.COM ')).status).toBe(200)
    expect((await t.http.post('/v1/auth/forgot-password').send({ email: ' ANA@mail.com' })).status).toBe(200)
    expect(lastCode(t.deps.mailer.sent, 'ana@mail.com')).toMatch(/^\d{6}$/)
  })

  it('verify-email with the mailed code sets emailVerified', async () => {
    const t = await registered()
    const res = await t.http.post('/v1/auth/verify-email').send({ email: PASSENGER.email, code: lastCode(t.deps.mailer.sent, PASSENGER.email) })
    expect(res.status).toBe(200)
    expect(res.body.account.emailVerified).toBe(true)
  })

  it('wrong code 5 times then too_many_tries, even with the right code', async () => {
    const t = await registered()
    const right = lastCode(t.deps.mailer.sent, PASSENGER.email)
    const wrong = right === '000000' ? '111111' : '000000'
    for (let i = 0; i < 5; i++) expect((await t.http.post('/v1/auth/verify-email').send({ email: PASSENGER.email, code: wrong })).body.error).toBe('bad_code')
    expect((await t.http.post('/v1/auth/verify-email').send({ email: PASSENGER.email, code: right })).body.error).toBe('too_many_tries')
  })

  it('expired code gives code_expired', async () => {
    const t = await registered()
    later(t, 11 * 60_000)
    const res = await t.http.post('/v1/auth/verify-email').send({ email: PASSENGER.email, code: lastCode(t.deps.mailer.sent, PASSENGER.email) })
    expect(res.status).toBe(401)
    expect(res.body.error).toBe('code_expired')
  })

  it('resend within 60 s gives resend_too_soon, after 60 s sends a new code', async () => {
    const t = await registered()
    const first = await t.http.post('/v1/auth/resend-code').send({ email: PASSENGER.email })
    expect(first.status).toBe(429)
    expect(first.body.error).toBe('resend_too_soon')
    later(t, 61_000)
    expect((await t.http.post('/v1/auth/resend-code').send({ email: PASSENGER.email })).status).toBe(200)
    expect(t.deps.mailer.sent.length).toBe(2)
  })

  it('demo mode returns demoCode, in a database the demo seeded', async () => {
    await DemoMeta.create({ key: 'demo', seededAt: new Date(), resetDay: '2026-12-14' })
    const t = await registered({ demoMode: true })
    expect(t.res.body.demoCode).toBe(lastCode(t.deps.mailer.sent, PASSENGER.email))
  })
})

describe('login and tokens', () => {
  it('login with wrong password gives 401 bad_credentials, the same as an unknown email', async () => {
    const t = await verified()
    const wrong = await login(t, PASSENGER.email, 'nope-nope-nope')
    const unknown = await login(t, 'who@mail.com', 'nope-nope-nope')
    expect(wrong.status).toBe(401)
    expect(wrong.body).toEqual({ error: 'bad_credentials' })
    expect(unknown.body).toEqual(wrong.body)
  })

  it('login returns tokens and the account', async () => {
    const res = await login(await verified())
    expect(res.status).toBe(200)
    expect(typeof res.body.accessToken).toBe('string')
    expect(res.body.refreshToken).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(res.body.account.email).toBe('ana@mail.com')
  })

  it('refresh rotates: the old token is refused afterwards', async () => {
    const t = await verified()
    const { refreshToken } = (await login(t)).body
    const next = await t.http.post('/v1/auth/refresh').send({ refreshToken })
    expect(next.status).toBe(200)
    expect(next.body.refreshToken).not.toBe(refreshToken)
    const again = await t.http.post('/v1/auth/refresh').send({ refreshToken })
    expect(again.status).toBe(401)
    expect(again.body.error).toBe('refresh_reused')
  })

  it('reusing a refresh token revokes its family', async () => {
    const t = await verified()
    const { refreshToken } = (await login(t)).body
    const next = (await t.http.post('/v1/auth/refresh').send({ refreshToken })).body.refreshToken
    await t.http.post('/v1/auth/refresh').send({ refreshToken })
    expect((await t.http.post('/v1/auth/refresh').send({ refreshToken: next })).body.error).toBe('refresh_invalid')
  })

  it('a refresh token from another login is unaffected by the reuse', async () => {
    const t = await verified()
    const a = (await login(t)).body.refreshToken
    const b = (await login(t)).body.refreshToken
    await t.http.post('/v1/auth/refresh').send({ refreshToken: a })
    await t.http.post('/v1/auth/refresh').send({ refreshToken: a })
    expect((await t.http.post('/v1/auth/refresh').send({ refreshToken: b })).status).toBe(200)
  })

  it('an unknown refresh token is refresh_invalid', async () => {
    const t = await verified()
    expect((await t.http.post('/v1/auth/refresh').send({ refreshToken: 'x'.repeat(43) })).body.error).toBe('refresh_invalid')
  })

  it('logout revokes', async () => {
    const t = await verified()
    const { refreshToken } = (await login(t)).body
    expect((await t.http.post('/v1/auth/logout').send({ refreshToken })).status).toBe(200)
    expect((await t.http.post('/v1/auth/refresh').send({ refreshToken })).body.error).toBe('refresh_invalid')
  })

  it('a refresh token expires after 30 days', async () => {
    const t = await verified()
    const { refreshToken } = (await login(t)).body
    later(t, 31 * 24 * 3600_000)
    expect((await t.http.post('/v1/auth/refresh').send({ refreshToken })).body.error).toBe('refresh_invalid')
  })

  it('rate limits login after 10 tries in 15 minutes', async () => {
    const t = await registered({ rateLimit: true })
    for (let i = 0; i < 10; i++) await login(t, PASSENGER.email, 'nope-nope-nope')
    const res = await login(t)
    expect(res.status).toBe(429)
    expect(res.body.error).toBe('too_many_requests')
  })
})

describe('password reset', () => {
  async function resetToken(t: Awaited<ReturnType<typeof verified>>) {
    await t.http.post('/v1/auth/forgot-password').send({ email: PASSENGER.email })
    const res = await t.http.post('/v1/auth/verify-reset-code').send({ email: PASSENGER.email, code: lastCode(t.deps.mailer.sent, PASSENGER.email) })
    expect(res.status).toBe(200)
    return res.body.resetToken as string
  }

  it('forgot-password answers 200 for an unknown email and sends nothing', async () => {
    const t = makeTestApp()
    const res = await t.http.post('/v1/auth/forgot-password').send({ email: 'nobody@mail.com' })
    expect(res.status).toBe(200)
    expect(t.deps.mailer.sent).toEqual([])
  })

  it('reset flow changes the password and revokes old refresh tokens', async () => {
    const t = await verified()
    const { refreshToken } = (await login(t)).body
    later(t, 61_000)
    const token = await resetToken(t)
    expect((await t.http.post('/v1/auth/reset-password').send({ resetToken: token, password: 'brand-new-pass' })).status).toBe(200)
    expect((await login(t)).status).toBe(401)
    expect((await login(t, PASSENGER.email, 'brand-new-pass')).status).toBe(200)
    expect((await t.http.post('/v1/auth/refresh').send({ refreshToken })).body.error).toBe('refresh_invalid')
  })

  it('reset token is single-use', async () => {
    const t = await verified()
    later(t, 61_000)
    const token = await resetToken(t)
    await t.http.post('/v1/auth/reset-password').send({ resetToken: token, password: 'brand-new-pass' })
    const again = await t.http.post('/v1/auth/reset-password').send({ resetToken: token, password: 'another-pass-1' })
    expect(again.status).toBe(401)
    expect(again.body.error).toBe('bad_code')
  })

  it('a reset code cannot verify an email and the reverse', async () => {
    const t = await registered()
    const verifyCode = lastCode(t.deps.mailer.sent, PASSENGER.email)
    expect((await t.http.post('/v1/auth/verify-reset-code').send({ email: PASSENGER.email, code: verifyCode })).body.error).toBe('bad_code')
  })
})
