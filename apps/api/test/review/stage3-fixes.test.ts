// Fixes from the stage 3 final review, each pinned by a test that failed first.
import { describe, expect, it } from 'vitest'
import { runSweep, sweepSteps } from '../../src/lib/sweep.ts'
import { Account } from '../../src/modules/accounts/account.model.ts'
import { Booking, BookingEvent } from '../../src/modules/bookings/booking.model.ts'
import { DriverStateModel } from '../../src/modules/drivers/driver-state.model.ts'
import { signParams } from '../../src/modules/uploads/cloudinary.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { lastCode, makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'
import { CENTRE, east } from '../helpers/places.ts'
import { fakeRealtime } from '../helpers/realtime.ts'
import { acceptedRide, approvedDriver, goOnline } from '../helpers/rides.ts'

useTestDb()

const CLOUD = { cloudName: 'todago-demo', apiKey: '123456', apiSecret: 's3cr3t' }

describe('stage 3 review fixes', () => {
  it('admin document links expire after 10 minutes', async () => {
    const t = makeTestApp({ cloudinary: CLOUD })
    const p = await seedAccount(t.deps, 'passenger')
    const publicId = `todago/id_photo/${p.id}/abc123`
    await t.http.post('/v1/me/documents').set(p.auth).send({ purpose: 'id_photo', publicId }).expect(200)
    const admin = await seedAccount(t.deps, 'admin')
    const [doc] = (await t.http.get(`/v1/admin/accounts/${p.id}/documents`).set(admin.auth)).body.items
    const url = new URL(doc.url)
    expect(url.origin + url.pathname).toBe('https://api.cloudinary.com/v1_1/todago-demo/image/download')
    const q = Object.fromEntries(url.searchParams)
    const now = Math.floor(t.deps.now().getTime() / 1000)
    expect(q).toMatchObject({ public_id: publicId, type: 'authenticated', api_key: '123456', timestamp: String(now), expires_at: String(now + 600) })
    const { signature, api_key, ...signed } = q
    expect(signature).toBe(signParams(signed, 's3cr3t'))
    expect(doc.expiresAt).toBe(new Date((now + 600) * 1000).toISOString())
  })

  it("a walk-in starts from the driver's own last fix; a far or stale start is refused", async () => {
    const t = makeTestApp()
    t.deps.realtime = fakeRealtime()
    const d = await approvedDriver(t.deps)
    await goOnline(t.http, d.auth, CENTRE)
    const far = await t.http.post('/v1/walkins').set(d.auth).send({ point: east(CENTRE, 2000) })
    expect(far.status).toBe(409)
    expect(far.body.error).toBe('start_mismatch')
    const near = await t.http.post('/v1/walkins').set(d.auth).send({ point: east(CENTRE, 40) })
    expect(near.status).toBe(201)
    expect((await Booking.findById(near.body.booking.id).lean())!.meterLastFix!.point).toEqual(CENTRE)
    t.deps.clock.at = new Date(t.deps.clock.at.getTime() + 61_000)
    const stale = await t.http.post('/v1/walkins').set(d.auth).send({ point: CENTRE })
    expect(stale.status).toBe(409)
    expect(stale.body.error).toBe('no_recent_fix')
  })

  it('the GCash change email names the number it sets, and the confirm answers with it', async () => {
    const t = makeTestApp()
    const d = await approvedDriver(t.deps)
    const email = (await Account.findById(d.id).lean())!.email
    await t.http.post('/v1/me/payout').set(d.auth).send({ gcashNumber: '09175554321' }).expect(200)
    const mail = t.deps.mailer.sent.filter((m) => m.to === email).at(-1)!
    expect(mail.text).toContain('4321')
    const ok = await t.http.post('/v1/me/payout/confirm').set(d.auth).send({ code: lastCode(t.deps.mailer.sent, email) })
    expect(ok.body.driver.payout.gcashNumber).toBe('+639175554321')
  })

  it('a failure after the status write never turns a done move into an error', async () => {
    const t = makeTestApp()
    const rt = fakeRealtime()
    t.deps.realtime = rt
    const d = await approvedDriver(t.deps)
    await goOnline(t.http, d.auth, east(CENTRE, 100))
    const { id } = await acceptedRide(t.deps, t.http, d)
    rt.emitToAccount = () => {
      throw new Error('socket layer down')
    }
    const res = await t.http.post(`/v1/bookings/${id}/progress`).set(d.auth).send({ event: 'arrive' })
    expect(res.status).toBe(200)
    expect(await BookingEvent.countDocuments({ bookingId: id, event: 'arrive' })).toBe(1)
  })

  it('the sweep repairs a seat count that drifted, but never one changed in the last 30 s', async () => {
    const t = makeTestApp()
    t.deps.realtime = fakeRealtime()
    const d = await approvedDriver(t.deps)
    await goOnline(t.http, d.auth, east(CENTRE, 100))
    await acceptedRide(t.deps, t.http, d) // 1 seat
    await DriverStateModel.updateOne({ driverId: d.id }, { capacityUsed: 3 })
    expect((await runSweep(t.deps)).seatRepair).toBe(0) // changed just now: maybe an accept in flight
    t.deps.clock.at = new Date(t.deps.clock.at.getTime() + 31_000)
    expect((await runSweep(t.deps)).seatRepair).toBe(1)
    expect((await DriverStateModel.findOne({ driverId: d.id }).lean())!.capacityUsed).toBe(1)
  })

  it('one failing sweep step does not stop the others', async () => {
    const t = makeTestApp()
    sweepSteps.unshift({ name: 'boom', run: async () => Promise.reject(new Error('boom')) })
    try {
      const out = await runSweep(t.deps)
      expect(out.boom).toBe(-1)
      expect(out.discountExpiry).toBeDefined()
    } finally {
      sweepSteps.splice(sweepSteps.findIndex((s) => s.name === 'boom'), 1)
    }
  })
})
