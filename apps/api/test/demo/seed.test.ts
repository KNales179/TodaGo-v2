import mongoose from 'mongoose'
import { beforeEach, describe, expect, it } from 'vitest'
import { Account } from '../../src/modules/accounts/account.model.ts'
import { DriverProfile, PassengerProfile } from '../../src/modules/accounts/profiles.model.ts'
import { Booking } from '../../src/modules/bookings/booking.model.ts'
import { canSeed, seedDemo, wipeDemo } from '../../src/modules/demo/seed.ts'
import { DEMO_LOGINS, DEMO_PASSWORD } from '../../src/modules/demo/logins.ts'
import { Appeal } from '../../src/modules/moderation/appeal.model.ts'
import { Report } from '../../src/modules/moderation/report.model.ts'
import { Toda } from '../../src/modules/todas/toda.model.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'

useTestDb()
const { deps, http } = makeTestApp({ demoMode: true })
const seed = () => seedDemo({ now: deps.now(), packsDir: deps.config.packsDir })
const idOf = async (role: string) => String((await Account.findOne({ demo: role }).lean())!._id)

describe('seedDemo', () => {
  beforeEach(seed)

  it('makes the four demo logins, and each password works', async () => {
    for (const role of ['passenger', 'driver', 'president'] as const) {
      const email = DEMO_LOGINS.find((l) => l.role === role)!.email
      const res = await http.post('/v1/auth/login').send({ email, password: DEMO_PASSWORD })
      expect(res.status, role).toBe(200)
      expect(res.body.accessToken).toBeTruthy()
    }
    const admin = await http.post('/v1/auth/login').send({ email: DEMO_LOGINS.find((l) => l.role === 'admin')!.email, password: DEMO_PASSWORD })
    expect(admin.body.mfa).toBe('verify')
    const mfa = await http.post('/v1/auth/mfa').send({ mfaToken: admin.body.mfaToken, code: admin.body.demoCode })
    expect(mfa.status).toBe(200)
    expect(mfa.body.account.roles).toEqual(['admin'])
  })

  it('makes bots, TODAs, queues and a month of history', async () => {
    expect(await Account.countDocuments({ bot: true })).toBe(3)
    expect(await Toda.countDocuments()).toBe(6)
    expect(await DriverProfile.countDocuments({ 'verification.status': 'pending' })).toBe(2)
    expect(await PassengerProfile.countDocuments({ 'discount.status': 'pending' })).toBe(2)
    expect(await Report.countDocuments()).toBe(3)
    expect(await Appeal.countDocuments({ status: 'pending' })).toBe(2)
    expect(await Booking.countDocuments({ passengerId: await idOf('passenger') })).toBeGreaterThanOrEqual(20)
    expect(await Booking.countDocuments({ driverId: await idOf('driver'), status: 'completed' })).toBeGreaterThanOrEqual(15)
    expect(await Booking.countDocuments({ requestedAt: { $gt: deps.now() } })).toBe(0)
    const me = await PassengerProfile.findOne({ accountId: await idOf('passenger') }).lean()
    expect(me!.discount).toMatchObject({ kind: 'student', status: 'approved' })
    const driver = await DriverProfile.findOne({ accountId: await idOf('driver') }).lean()
    expect(driver!.verification.status).toBe('approved')
    expect(driver!.payout.gcashNumber).toBeTruthy()
  })

  it('uses the same ids every time', async () => {
    const before = (await Account.find({}, { _id: 1 }).sort({ _id: 1 }).lean()).map((a) => String(a._id))
    await wipeDemo()
    await seed()
    const after = (await Account.find({}, { _id: 1 }).sort({ _id: 1 }).lean()).map((a) => String(a._id))
    expect(after).toEqual(before)
  })
})

describe('canSeed', () => {
  it('allows an empty database and a demo one, not a real one', async () => {
    expect(await canSeed()).toBe(true)
    await seed()
    expect(await canSeed()).toBe(true)
    await wipeDemo()
    await Account.create({ email: 'real@person.ph', passwordHash: 'x', roles: ['passenger'] })
    expect(await canSeed()).toBe(false)
    await expect(seed()).rejects.toThrow(/not a demo database/)
    expect(await mongoose.connection.db!.collection('accounts').countDocuments()).toBe(1)
  })
})
