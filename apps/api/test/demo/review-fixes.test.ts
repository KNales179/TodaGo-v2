// Stage 6 final review fixes (spec §16).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Account } from '../../src/modules/accounts/account.model.ts'
import { PassengerProfile } from '../../src/modules/accounts/profiles.model.ts'
import { Booking } from '../../src/modules/bookings/booking.model.ts'
import { DEMO_LOGINS, DEMO_PASSWORD } from '../../src/modules/demo/logins.ts'
import { demoReset } from '../../src/modules/demo/reset.ts'
import { canSeed, seedDemo } from '../../src/modules/demo/seed.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'

useTestDb()
afterEach(() => vi.restoreAllMocks())
const on = makeTestApp({ demoMode: true })
const seed = () => seedDemo({ now: on.deps.now(), packsDir: on.deps.config.packsDir })

describe('an interrupted demo seed', () => {
  it('still counts as a demo database, and the next reset seeds it whole', async () => {
    await seed()
    vi.spyOn(Booking, 'insertMany').mockRejectedValueOnce(new Error('process died'))
    await expect(seed()).rejects.toThrow('process died')
    expect(await Account.exists({})).toBeTruthy()
    expect(await canSeed()).toBe(true)
    expect(await demoReset(on.deps)).toBeGreaterThan(0)
    expect(await Booking.countDocuments()).toBeGreaterThan(100)
  })
})

describe('demo codes against a real database', () => {
  it('a database the demo never seeded gets no reset code in the response', async () => {
    const real = await seedAccount(on.deps, 'passenger')
    const email = (await Account.findById(real.id).lean())!.email
    const res = await on.http.post('/v1/auth/forgot-password').send({ email })
    expect(res.status).toBe(200)
    expect(res.body.demoCode).toBeUndefined()
  })
  it('a seeded demo database still shows codes for sample accounts', async () => {
    await seed()
    const sample = await Account.findOne({ demo: null, bot: { $ne: true }, roles: 'passenger' }).lean()
    const res = await on.http.post('/v1/auth/forgot-password').send({ email: sample!.email })
    expect(res.body.demoCode).toMatch(/^\d{6}$/)
  })
})

describe('the demo passenger discount', () => {
  it('cannot be put back to pending by a visitor', async () => {
    await seed()
    const login = await on.http.post('/v1/auth/login').send({ email: DEMO_LOGINS[0]!.email, password: DEMO_PASSWORD })
    const res = await on.http
      .post('/v1/me/discount')
      .set({ Authorization: `Bearer ${login.body.accessToken}` })
      .send({ kind: 'senior', validUntil: new Date(on.deps.now().getTime() + 90 * 86_400_000).toISOString() })
    expect([res.status, res.body.error]).toEqual([403, 'demo_locked'])
    const p = await PassengerProfile.findOne({ accountId: login.body.account.id }).lean()
    expect(p!.discount!.status).toBe('approved')
  })
})
