import { describe, expect, it } from 'vitest'
import { Account } from '../../src/modules/accounts/account.model.ts'
import { PassengerProfile } from '../../src/modules/accounts/profiles.model.ts'
import { Notification } from '../../src/modules/notifications/notification.model.ts'
import { notify } from '../../src/modules/notifications/notify.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'
import { fakeRealtime } from '../helpers/realtime.ts'

useTestDb()

const TOKEN = 'ExponentPushToken[abc123]'

function world() {
  const t = makeTestApp()
  const rt = fakeRealtime()
  t.deps.realtime = rt
  return { ...t, rt }
}

describe('notify', () => {
  it('stores, emits and pushes when offline', async () => {
    const t = world()
    const p = await seedAccount(t.deps, 'passenger')
    await Account.updateOne({ _id: p.id }, { pushTokens: [TOKEN] })
    await notify(t.deps, p.id, 'ride_accepted', { bookingId: 'b1' })
    expect(await Notification.countDocuments({ accountId: p.id, kind: 'ride_accepted' })).toBe(1)
    expect(t.rt.to(p.id, 'notification')).toHaveLength(1)
    expect(t.deps.push.sent).toHaveLength(1)
    expect(t.deps.push.sent[0]).toMatchObject({ tokens: [TOKEN], msg: { data: { kind: 'ride_accepted', bookingId: 'b1' } } })
  })

  it('no push when the socket is live', async () => {
    const t = world()
    const p = await seedAccount(t.deps, 'passenger')
    await Account.updateOne({ _id: p.id }, { pushTokens: [TOKEN] })
    t.rt.live.add(p.id)
    await notify(t.deps, p.id, 'ride_accepted', {})
    expect(t.deps.push.sent).toHaveLength(0)
  })

  it('a push failure never fails notify', async () => {
    const t = world()
    const p = await seedAccount(t.deps, 'passenger')
    await Account.updateOne({ _id: p.id }, { pushTokens: [TOKEN] })
    t.deps.push = { sent: [], send: async () => Promise.reject(new Error('expo down')) }
    await expect(notify(t.deps, p.id, 'ride_expired', {})).resolves.toBeUndefined()
    expect(await Notification.countDocuments({ accountId: p.id })).toBe(1)
  })
})

describe('notification routes', () => {
  it('list and read', async () => {
    const t = world()
    const p = await seedAccount(t.deps, 'passenger')
    const other = await seedAccount(t.deps, 'passenger')
    for (const kind of ['ride_accepted', 'driver_arrived', 'ride_cancelled'] as const) {
      await notify(t.deps, p.id, kind, {})
      t.deps.clock.at = new Date(t.deps.clock.at.getTime() + 1000)
    }
    await notify(t.deps, other.id, 'ride_accepted', {})
    const list = await t.http.get('/v1/notifications').set(p.auth)
    expect(list.status).toBe(200)
    expect(list.body.unread).toBe(3)
    expect(list.body.items.map((n: { kind: string }) => n.kind)).toEqual(['ride_cancelled', 'driver_arrived', 'ride_accepted'])
    expect(list.body.items[0]).toMatchObject({ title: expect.any(String), body: expect.any(String), readAt: null })

    const otherId = (await t.http.get('/v1/notifications').set(other.auth)).body.items[0].id
    await t.http.post('/v1/notifications/read').set(p.auth).send({ ids: [list.body.items[0].id, otherId] }).expect(200)
    expect((await t.http.get('/v1/notifications').set(p.auth)).body.unread).toBe(2)
    expect((await t.http.get('/v1/notifications').set(other.auth)).body.unread).toBe(1)

    await t.http.post('/v1/notifications/read').set(p.auth).send({}).expect(200)
    expect((await t.http.get('/v1/notifications').set(p.auth)).body.unread).toBe(0)
  })

  it('push tokens: at most 5, newest kept, delete removes', async () => {
    const t = world()
    const p = await seedAccount(t.deps, 'passenger')
    for (let i = 1; i <= 6; i++) await t.http.post('/v1/me/push-tokens').set(p.auth).send({ token: `ExponentPushToken[t${i}]` }).expect(200)
    await t.http.post('/v1/me/push-tokens').set(p.auth).send({ token: 'ExponentPushToken[t6]' }).expect(200)
    let acc = await Account.findById(p.id).lean()
    expect(acc!.pushTokens).toEqual(['ExponentPushToken[t2]', 'ExponentPushToken[t3]', 'ExponentPushToken[t4]', 'ExponentPushToken[t5]', 'ExponentPushToken[t6]'])
    await t.http.delete('/v1/me/push-tokens').set(p.auth).send({ token: 'ExponentPushToken[t2]' }).expect(200)
    acc = await Account.findById(p.id).lean()
    expect(acc!.pushTokens).not.toContain('ExponentPushToken[t2]')
    const bad = await t.http.post('/v1/me/push-tokens').set(p.auth).send({ token: 'not-a-token' })
    expect(bad.status).toBe(400)
  })

  it('the discount and verification decisions notify', async () => {
    const t = world()
    const admin = await seedAccount(t.deps, 'admin')
    const p = await seedAccount(t.deps, 'passenger')
    const d = await seedAccount(t.deps, 'driver')
    await PassengerProfile.updateOne({ accountId: p.id }, { discount: { kind: 'student', status: 'pending', validUntil: new Date('2027-06-01') } })
    await t.http.post(`/v1/admin/discounts/${p.id}`).set(admin.auth).send({ decision: 'approved' }).expect(200)
    await t.http.post(`/v1/admin/drivers/${d.id}/verification`).set(admin.auth).send({ decision: 'rejected', note: 'blurry' }).expect(200)
    expect(await Notification.findOne({ accountId: p.id, kind: 'discount_decided' }).lean()).toMatchObject({ data: { decision: 'approved' } })
    expect(await Notification.findOne({ accountId: d.id, kind: 'verification_decided' }).lean()).toMatchObject({ data: { decision: 'rejected', note: 'blurry' } })
  })
})
