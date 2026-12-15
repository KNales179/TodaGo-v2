import { haversineM, type LngLat } from '@todago/core'
import { SAMPLE_TODAS } from '@todago/demo'
import { beforeEach, describe, expect, it } from 'vitest'
import { runSweep } from '../../src/lib/sweep.ts'
import { Account } from '../../src/modules/accounts/account.model.ts'
import { Booking } from '../../src/modules/bookings/booking.model.ts'
import { Message } from '../../src/modules/chat/message.model.ts'
import { BotRun } from '../../src/modules/demo/bot-run.model.ts'
import { demoBot } from '../../src/modules/demo/bot.ts'
import { seedDemo } from '../../src/modules/demo/seed.ts'
import { DriverStateModel } from '../../src/modules/drivers/driver-state.model.ts'
import { freshAuth, seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'
import { SM } from '../helpers/places.ts'
import { fakeRealtime } from '../helpers/realtime.ts'

useTestDb()
const { deps, http } = makeTestApp({ demoMode: true })
const rt = fakeRealtime()
deps.realtime = rt
const t0 = deps.now().getTime()
const main = SAMPLE_TODAS[0]!.lines.find((l) => l.isMain)!
const PICKUP = { point: main.path[2]!, label: 'Near the Grand Terminal' }

let passenger: { id: string }
beforeEach(async () => {
  deps.clock.at = new Date(t0)
  rt.emitted.length = 0
  await seedDemo({ now: deps.now(), packsDir: deps.config.packsDir })
  passenger = { id: String((await Account.findOne({ demo: 'passenger' }).lean())!._id) }
})

const sweepAt = async (ms: number) => {
  deps.clock.at = new Date(t0 + ms)
  await runSweep(deps)
}
async function bookAs(who: { id: string }, payment: 'cash' | 'gcash' = 'cash') {
  const auth = await freshAuth(deps, who)
  const q = await http.post('/v1/quotes').set(auth).send({ pickup: PICKUP, dropoff: { point: SM, label: 'SM City Lucena' }, bookingType: 'CLASSIC' })
  expect(q.status).toBe(201)
  const b = await http.post('/v1/bookings').set(auth).send({ quoteId: q.body.quoteId, optionIndex: 0, payment })
  expect(b.status).toBe(201)
  return b.body.booking.id as string
}
const ride = async (id: string) => (await Booking.findById(id).lean())!
/** Sweeps every 5 s from `from` until the ride reaches `status`; returns the time it got there. */
async function sweepUntil(id: string, status: string, from: number, maxMs = 30 * 60_000) {
  for (let t = from; t < from + maxMs; t += 5000) {
    await sweepAt(t)
    if ((await ride(id)).status === status) return t
  }
  throw new Error(`never reached ${status}; at ${(await ride(id)).status}`)
}
const botState = async (id: string) => (await DriverStateModel.findOne({ driverId: (await ride(id)).driverId }).lean())!

describe('demo bot driver', () => {
  it('takes a ride nobody accepted after 20 s and drives it to completed', async () => {
    const id = await bookAs(passenger)
    await sweepAt(19_000)
    expect((await ride(id)).status).toBe('requested')
    await sweepAt(20_000)
    const taken = await ride(id)
    expect(taken.status).toBe('assigned')
    expect((await Account.findById(taken.driverId).lean())!.bot).toBe(true)
    expect(await Message.countDocuments({ bookingId: id, senderKind: 'driver' })).toBe(1)
    expect(rt.to(passenger.id, 'chat:message')).toHaveLength(1)

    const dist = async () => {
      const p = (await botState(id)).location!.coordinates as LngLat
      return haversineM(...p, ...PICKUP.point)
    }
    await sweepAt(25_000)
    const early = await dist()
    const arrivedAt = await sweepUntil(id, 'arrived', 30_000)
    expect(await dist()).toBeLessThan(early)
    expect(rt.to(passenger.id, 'ride:driver_location').length).toBeGreaterThan(1)

    await sweepAt(arrivedAt + 5000)
    expect((await ride(id)).status).toBe('arrived')
    await sweepAt(arrivedAt + 10_000)
    expect((await ride(id)).status).toBe('on_trip')
    const droppedAt = await sweepUntil(id, 'awaiting_payment', arrivedAt + 15_000)
    await sweepAt(droppedAt + 5000)
    expect((await ride(id)).status).toBe('completed')
    const state = await botState(id)
    expect([state.online, state.capacityUsed]).toEqual([false, 0])
    expect(await BotRun.countDocuments()).toBe(0)
  })

  it('confirms a GCash ride once the passenger says they paid', async () => {
    const id = await bookAs(passenger, 'gcash')
    await sweepAt(20_000)
    const arrivedAt = await sweepUntil(id, 'arrived', 25_000)
    const droppedAt = await sweepUntil(id, 'awaiting_payment', arrivedAt + 10_000)
    await sweepAt(droppedAt + 10_000)
    expect((await ride(id)).status).toBe('awaiting_payment')
    await http.post(`/v1/bookings/${id}/paid`).set(await freshAuth(deps, passenger)).expect(200)
    await sweepAt(droppedAt + 15_000)
    expect((await ride(id)).status).toBe('completed')
  })

  it('stops when the passenger cancels on the way', async () => {
    const id = await bookAs(passenger)
    await sweepAt(20_000)
    await sweepAt(25_000)
    await http.post(`/v1/bookings/${id}/cancel`).set(await freshAuth(deps, passenger)).send({ reason: 'Found another ride' }).expect(200)
    await sweepAt(30_000)
    expect(await BotRun.countDocuments()).toBe(0)
    const state = await botState(id)
    expect([state.online, state.capacityUsed]).toEqual([false, 0])
    await sweepAt(35_000)
    expect((await ride(id)).status).toBe('cancelled')
  })

  it('gives each ride its own bot, and a fourth ride waits', async () => {
    const others = [await seedAccount(deps, 'passenger'), await seedAccount(deps, 'passenger'), await seedAccount(deps, 'passenger')]
    const ids = [await bookAs(passenger), ...(await Promise.all(others.map((o) => bookAs(o))))]
    await sweepAt(20_000)
    const rides = await Promise.all(ids.map(ride))
    const drivers = rides.filter((r) => r.status === 'assigned').map((r) => String(r.driverId))
    expect(drivers).toHaveLength(3)
    expect(new Set(drivers).size).toBe(3)
    expect(rides.filter((r) => r.status === 'requested')).toHaveLength(1)
  })

  it('does nothing outside demo mode', async () => {
    const off = makeTestApp({ demoMode: false }).deps
    off.clock.at = new Date(t0 + 60_000)
    const id = await bookAs(passenger)
    expect(await demoBot(off)).toBe(0)
    expect((await ride(id)).status).toBe('requested')
  })
})
