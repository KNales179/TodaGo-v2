import { describe, expect, it } from 'vitest'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'
import { CENTRE, east } from '../helpers/places.ts'
import { fakeRealtime } from '../helpers/realtime.ts'
import { acceptedRide, approvedDriver, completeRide, goOnline } from '../helpers/rides.ts'

useTestDb()

async function world() {
  const t = makeTestApp()
  t.deps.realtime = fakeRealtime()
  const d = await approvedDriver(t.deps)
  await goOnline(t.http, d.auth, east(CENTRE, 100))
  return { t, d }
}

describe('ratings', () => {
  it('the passenger rates a completed ride once', async () => {
    const w = await world()
    const r = await acceptedRide(w.t.deps, w.t.http, w.d)
    const early = await w.t.http.post(`/v1/bookings/${r.id}/rating`).set(r.p.auth).send({ stars: 5 })
    expect(early.status).toBe(409)
    expect(early.body.error).toBe('not_allowed')
    await completeRide(w.t.http, w.d, r.id)
    expect((await w.t.http.post(`/v1/bookings/${r.id}/rating`).set(w.d.auth).send({ stars: 5 })).status).toBe(403)
    await w.t.http.post(`/v1/bookings/${r.id}/rating`).set(r.p.auth).send({ stars: 5, comment: 'Mabait si kuya' }).expect(201)
    const twice = await w.t.http.post(`/v1/bookings/${r.id}/rating`).set(r.p.auth).send({ stars: 1 })
    expect(twice.status).toBe(409)
    expect(twice.body.error).toBe('already_rated')
    expect((await w.t.http.post(`/v1/bookings/${r.id}/rating`).set(r.p.auth).send({ stars: 6 })).status).toBe(400)
  })

  it("the driver's shown rating is sum/count to one decimal", async () => {
    const w = await world()
    const a = await acceptedRide(w.t.deps, w.t.http, w.d)
    await completeRide(w.t.http, w.d, a.id)
    const b = await acceptedRide(w.t.deps, w.t.http, w.d)
    await completeRide(w.t.http, w.d, b.id)
    const before = (await w.t.http.get(`/v1/bookings/${a.id}`).set(a.p.auth)).body.booking.driver.rating
    expect(before).toBeNull()
    await w.t.http.post(`/v1/bookings/${a.id}/rating`).set(a.p.auth).send({ stars: 5 }).expect(201)
    await w.t.http.post(`/v1/bookings/${b.id}/rating`).set(b.p.auth).send({ stars: 4 }).expect(201)
    expect((await w.t.http.get(`/v1/bookings/${a.id}`).set(a.p.auth)).body.booking.driver.rating).toBe(4.5)
  })
})
