import { describe, expect, it } from 'vitest'
import { freshAuth, seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'
import { CENTRE, east } from '../helpers/places.ts'
import { fakeRealtime } from '../helpers/realtime.ts'
import { approvedDriver, book, goOnline } from '../helpers/rides.ts'

useTestDb()

async function world(over = {}) {
  const t = makeTestApp(over)
  const rt = fakeRealtime()
  t.deps.realtime = rt
  const d = await approvedDriver(t.deps)
  await goOnline(t.http, d.auth, east(CENTRE, 100))
  const p = await seedAccount(t.deps, 'passenger')
  const id = (await book(t.http, p.auth)).body.booking.id as string
  return { t, rt, d, p, id }
}
type W = Awaited<ReturnType<typeof world>>
const say = (w: W, auth: Record<string, string>, text: string) => w.t.http.post(`/v1/bookings/${w.id}/messages`).set(auth).send({ text })
const accept = (w: W) => w.t.http.post(`/v1/bookings/${w.id}/accept`).set(w.d.auth).expect(200)

describe('ride chat', () => {
  it('participants chat after accept and the other side gets chat:message', async () => {
    const w = await world()
    await accept(w)
    const sent = await say(w, w.p.auth, '  Nasa gate po ako  ')
    expect(sent.status).toBe(201)
    expect(sent.body.message).toMatchObject({ bookingId: w.id, from: 'passenger', text: 'Nasa gate po ako' })
    expect(w.rt.to(w.d.id, 'chat:message')).toEqual([sent.body.message])
    await say(w, w.d.auth, 'Papunta na').expect(201)
    expect(w.rt.to(w.p.id, 'chat:message')).toHaveLength(1)
    const list = (await w.t.http.get(`/v1/bookings/${w.id}/messages`).set(w.d.auth)).body
    expect(list.items.map((m: { text: string }) => m.text)).toEqual(['Papunta na', 'Nasa gate po ako'])
  })

  it('before accept → 409 chat_closed', async () => {
    const w = await world()
    const res = await say(w, w.p.auth, 'hello?')
    expect(res.status).toBe(409)
    expect(res.body.error).toBe('chat_closed')
  })

  it('open for 1 hour after the ride ends', async () => {
    const w = await world()
    await accept(w)
    await w.t.http.post(`/v1/bookings/${w.id}/cancel`).set(w.p.auth).send({ reason: 'changed plans' }).expect(200)
    w.t.deps.clock.at = new Date(w.t.deps.clock.at.getTime() + 59 * 60_000)
    await say(w, await freshAuth(w.t.deps, w.p), 'Naiwan ko po ang payong').expect(201)
    w.t.deps.clock.at = new Date(w.t.deps.clock.at.getTime() + 60_001)
    const late = await say(w, await freshAuth(w.t.deps, w.p), 'hello?')
    expect(late.status).toBe(409)
    expect(late.body.error).toBe('chat_closed')
  })

  it('a stranger → 404; an admin reads but cannot send', async () => {
    const w = await world()
    await accept(w)
    await say(w, w.p.auth, 'hi').expect(201)
    const stranger = await seedAccount(w.t.deps, 'passenger')
    expect((await say(w, stranger.auth, 'hi')).status).toBe(404)
    expect((await w.t.http.get(`/v1/bookings/${w.id}/messages`).set(stranger.auth)).status).toBe(404)
    const admin = await seedAccount(w.t.deps, 'admin')
    expect((await w.t.http.get(`/v1/bookings/${w.id}/messages`).set(admin.auth)).body.items).toHaveLength(1)
    expect((await say(w, admin.auth, 'hi')).status).toBe(403)
  })

  it('pages of 50, newest first, with before', async () => {
    const w = await world()
    await accept(w)
    for (let i = 1; i <= 55; i++) await say(w, i % 2 ? w.p.auth : w.d.auth, `m${i}`).expect(201)
    const one = (await w.t.http.get(`/v1/bookings/${w.id}/messages`).set(w.p.auth)).body
    expect(one.items).toHaveLength(50)
    expect(one.items[0].text).toBe('m55')
    const two = (await w.t.http.get(`/v1/bookings/${w.id}/messages?before=${one.next}`).set(w.p.auth)).body
    expect(two.items.map((m: { text: string }) => m.text)).toEqual(['m5', 'm4', 'm3', 'm2', 'm1'])
    expect(two.next).toBeNull()
  })

  it('whitespace-only or too long text → 400', async () => {
    const w = await world()
    await accept(w)
    expect((await say(w, w.p.auth, '   ')).status).toBe(400)
    expect((await say(w, w.p.auth, 'x'.repeat(1001))).status).toBe(400)
  })

  it('30 messages a minute', async () => {
    const w = await world({ rateLimit: true })
    await accept(w)
    for (let i = 0; i < 30; i++) await say(w, w.p.auth, `m${i}`).expect(201)
    expect((await say(w, w.p.auth, 'one more')).status).toBe(429)
    await say(w, w.d.auth, 'the driver is not limited by the passenger').expect(201)
  })
})
