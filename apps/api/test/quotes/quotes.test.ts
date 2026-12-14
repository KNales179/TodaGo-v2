import { DEFAULT_FARE_CONFIG, planTrip, quoteTrip } from '@todago/core'
import mongoose from 'mongoose'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PassengerProfile } from '../../src/modules/accounts/profiles.model.ts'
import { Quote } from '../../src/modules/quotes/quote.model.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'
import { CENTRE, SM, testPack } from '../helpers/places.ts'

useTestDb()

const body = (over: object = {}) => ({
  pickup: { point: CENTRE, label: 'Lucena centre' },
  dropoff: { point: SM, label: 'SM City Lucena' },
  bookingType: 'CLASSIC',
  ...over,
})

async function world() {
  const t = makeTestApp()
  const p = await seedAccount(t.deps, 'passenger')
  return { t, p }
}

describe('POST /v1/quotes', () => {
  it('a quote between two Lucena places', async () => {
    const { t, p } = await world()
    const res = await t.http.post('/v1/quotes').set(p.auth).send(body())
    expect(res.status).toBe(201)
    const core = quoteTrip(testPack, CENTRE, SM, { bookingType: 'CLASSIC', now: t.deps.now() })
    if (!core.ok) throw new Error(core.error)
    expect(res.body.options).toHaveLength(core.options.length)
    expect(res.body.options[0]).toMatchObject({ index: 0, distanceM: core.options[0]!.route.distanceM, fare: core.options[0]!.quote })
    expect(res.body.options[0].coords.length).toBeGreaterThan(1)
    expect(res.body.expiresAt).toBe(new Date(t.deps.now().getTime() + 600_000).toISOString())
    expect(res.body).toMatchObject({ faresVersion: 1, todaId: null, zone: 'FAR', quoteId: expect.any(String) })
    expect(await Quote.countDocuments({ passengerId: p.id })).toBe(1)
  })

  it("the passenger's approved, unexpired discount is applied; an expired one is not", async () => {
    const { t, p } = await world()
    await PassengerProfile.updateOne({ accountId: p.id }, { discount: { kind: 'student', status: 'approved', validUntil: new Date('2027-06-01') } })
    const on = await t.http.post('/v1/quotes').set(p.auth).send(body())
    expect(on.body.options[0].fare.discountPct).toBe(DEFAULT_FARE_CONFIG.discounts.percent)
    await PassengerProfile.updateOne({ accountId: p.id }, { 'discount.validUntil': new Date('2026-12-13') })
    const off = await t.http.post('/v1/quotes').set(p.auth).send(body())
    expect(off.body.options[0].fare.discountPct).toBe(0)
  })

  it('uses the current fare version', async () => {
    const { t, p } = await world()
    const admin = await seedAccount(t.deps, 'admin')
    const cfg = { ...DEFAULT_FARE_CONFIG, regular: { ...DEFAULT_FARE_CONFIG.regular, baseFare: 40 } }
    await t.http.post('/v1/admin/fares').set(admin.auth).send(cfg).expect(201)
    const res = await t.http.post('/v1/quotes').set(p.auth).send(body())
    expect(res.body.faresVersion).toBe(2)
    expect(res.body.options[0].fare.total).toBeGreaterThanOrEqual(40)
  })

  it('the TODA and zone come from matchToda', async () => {
    const { t, p } = await world()
    const admin = await seedAccount(t.deps, 'admin')
    const plan = planTrip(testPack, CENTRE, SM)
    if (plan.kind !== 'route') throw new Error(plan.kind)
    const toda = (await t.http.post('/v1/admin/todas').set(admin.auth).send({ name: 'Centre TODA', terminal: CENTRE })).body.toda
    await t.http.post(`/v1/admin/todas/${toda.id}/lines`).set(admin.auth).send({ name: 'Centre – SM', path: plan.coords, isMain: true }).expect(201)
    const res = await t.http.post('/v1/quotes').set(p.auth).send(body())
    expect(res.body).toMatchObject({ todaId: toda.id, zone: 'INTODA' })
  })

  it('the TODA cache never serves lines from a database that was reset', async () => {
    const { t, p } = await world()
    const admin = await seedAccount(t.deps, 'admin')
    const plan = planTrip(testPack, CENTRE, SM)
    if (plan.kind !== 'route') throw new Error(plan.kind)
    const make = async (name: string) => {
      const toda = (await t.http.post('/v1/admin/todas').set(admin.auth).send({ name, terminal: CENTRE })).body.toda
      await t.http.post(`/v1/admin/todas/${toda.id}/lines`).set(admin.auth).send({ name: `${name} line`, path: plan.coords, isMain: true }).expect(201)
      return toda.id as string
    }
    const first = await make('First TODA')
    expect((await t.http.post('/v1/quotes').set(p.auth).send(body())).body.todaId).toBe(first)
    // Same version number again, different data: what a reset database (tests, a demo reset) looks like.
    await Promise.all(['todas', 'todalines', 'metas'].map((c) => mongoose.connection.db!.collection(c).deleteMany({})))
    const second = await make('Second TODA')
    expect((await t.http.post('/v1/quotes').set(p.auth).send(body())).body.todaId).toBe(second)
  })

  it('outside Lucena → 422 outside; GROUP of 6 → 400 invalid_party_size', async () => {
    const { t, p } = await world()
    const out = await t.http.post('/v1/quotes').set(p.auth).send(body({ dropoff: { point: [121.0, 14.6], label: 'Manila' } }))
    expect(out.status).toBe(422)
    expect(out.body.error).toBe('outside')
    const six = await t.http.post('/v1/quotes').set(p.auth).send(body({ bookingType: 'GROUP', partySize: 6 }))
    expect(six.status).toBe(400)
    expect(six.body.error).toBe('invalid_party_size')
  })

  it('no pack → 503 pack_missing', async () => {
    const t = makeTestApp({ packsDir: mkdtempSync(join(tmpdir(), 'nopack-')) })
    const p = await seedAccount(t.deps, 'passenger')
    const res = await t.http.post('/v1/quotes').set(p.auth).send(body())
    expect(res.status).toBe(503)
    expect(res.body.error).toBe('pack_missing')
  })
})
