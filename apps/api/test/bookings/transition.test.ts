import { describe, expect, it } from 'vitest'
import { Booking, BookingEvent } from '../../src/modules/bookings/booking.model.ts'
import { transition } from '../../src/modules/bookings/transition.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'
import { fakeRealtime } from '../helpers/realtime.ts'
import { approvedDriver, book } from '../helpers/rides.ts'

useTestDb()

async function assigned() {
  const t = makeTestApp()
  t.deps.realtime = fakeRealtime()
  const p = await seedAccount(t.deps, 'passenger')
  const d = await approvedDriver(t.deps)
  const b = (await book(t.http, p.auth)).body.booking
  await Booking.updateOne({ _id: b.id }, { status: 'assigned', driverId: d.id })
  return { t, p, d, id: b.id as string }
}

const err = async (p: Promise<unknown>) => {
  try {
    await p
    return 'resolved'
  } catch (e) {
    return `${(e as { status: number }).status} ${(e as { code: string }).code}`
  }
}

describe('transition()', () => {
  it('moves through the table and logs each move', async () => {
    const { t, d, id } = await assigned()
    const actor = { kind: 'driver' as const, id: d.id }
    for (const [event, to] of [['arrive', 'arrived'], ['board', 'on_trip'], ['drop_off', 'awaiting_payment'], ['confirm_paid', 'completed']] as const) {
      const b = await transition(t.deps, id, event, actor)
      expect(b.status).toBe(to)
    }
    expect((await Booking.findById(id).lean())!.finishedAt).toEqual(t.deps.now())
    expect(await BookingEvent.countDocuments({ bookingId: id })).toBe(5)
  })

  it('refuses the wrong actor, a stranger, a missing reason and a final ride', async () => {
    const { t, p, d, id } = await assigned()
    const other = await approvedDriver(t.deps)
    expect(await err(transition(t.deps, id, 'arrive', { kind: 'passenger', id: p.id }))).toBe('403 wrong_actor')
    expect(await err(transition(t.deps, id, 'arrive', { kind: 'driver', id: other.id }))).toBe('404 not_found')
    expect(await err(transition(t.deps, id, 'cancel', { kind: 'driver', id: d.id }, ' '))).toBe('400 reason_required')
    expect(await err(transition(t.deps, id, 'confirm_paid', { kind: 'driver', id: d.id }))).toBe('409 not_allowed')
    await transition(t.deps, id, 'cancel', { kind: 'passenger', id: p.id }, 'found another ride')
    expect(await err(transition(t.deps, id, 'arrive', { kind: 'driver', id: d.id }))).toBe('409 not_allowed')
    expect(await err(transition(t.deps, '0123456789abcdef01234567', 'arrive', { kind: 'driver', id: d.id }))).toBe('404 not_found')
  })

  it('a stale status loses with conflict', async () => {
    const { t, p, d, id } = await assigned()
    const results = await Promise.all([
      err(transition(t.deps, id, 'arrive', { kind: 'driver', id: d.id })),
      err(transition(t.deps, id, 'cancel', { kind: 'passenger', id: p.id }, 'late')),
    ])
    expect(results.filter((r) => r === 'resolved')).toHaveLength(1)
    expect(results.find((r) => r !== 'resolved')).toMatch(/^409 (conflict|not_allowed)$/)
    expect(await BookingEvent.countDocuments({ bookingId: id })).toBe(2)
  })

  it('a finished ride frees the passenger to book again', async () => {
    const { t, p, id } = await assigned()
    await transition(t.deps, id, 'cancel', { kind: 'passenger', id: p.id }, 'changed plans')
    expect((await book(t.http, p.auth)).status).toBe(201)
  })
})
