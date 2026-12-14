import { describe, expect, test } from 'vitest'
import { allowedEvents, FINAL_STATUSES, nextStatus, type Actor, type RideEvent, type RideStatus } from '../../src/index.ts'

const STATUSES: RideStatus[] = ['requested', 'assigned', 'arrived', 'on_trip', 'awaiting_payment', 'completed', 'expired', 'cancelled']
const EVENTS: RideEvent[] = ['accept', 'arrive', 'board', 'drop_off', 'confirm_paid', 'expire', 'cancel']
const ACTORS: Actor[] = ['passenger', 'driver', 'admin', 'system']

// Spec §4, one row per allowed move.
const ALLOWED: [RideStatus, RideEvent, Actor[], RideStatus][] = [
  ['requested', 'accept', ['driver'], 'assigned'],
  ['assigned', 'arrive', ['driver'], 'arrived'],
  ['arrived', 'board', ['driver'], 'on_trip'],
  ['on_trip', 'drop_off', ['driver'], 'awaiting_payment'],
  ['awaiting_payment', 'confirm_paid', ['driver'], 'completed'],
  ['requested', 'expire', ['system'], 'expired'],
  ['requested', 'cancel', ['passenger', 'admin'], 'cancelled'],
  ['assigned', 'cancel', ['passenger', 'driver', 'admin'], 'cancelled'],
  ['arrived', 'cancel', ['passenger', 'driver', 'admin'], 'cancelled'],
  ['on_trip', 'cancel', ['admin'], 'cancelled'],
]

describe('allowed moves', () => {
  for (const [from, event, actors, to] of ALLOWED)
    for (const actor of actors)
      test(`${from} --${event}/${actor}--> ${to}`, () => expect(nextStatus(from, event, actor, 'changed plans')).toEqual({ ok: true, to }))
})

test('every other combination is refused with the right error', () => {
  for (const from of STATUSES)
    for (const event of EVENTS)
      for (const actor of ACTORS) {
        const row = ALLOWED.find(([f, e]) => f === from && e === event)
        if (row?.[2].includes(actor)) continue
        const expected = row ? 'wrong_actor' : 'not_allowed'
        expect(nextStatus(from, event, actor, 'x'), `${from}/${event}/${actor}`).toEqual({ ok: false, error: expected })
      }
})

test('cancel needs a reason', () => {
  expect(nextStatus('assigned', 'cancel', 'passenger')).toEqual({ ok: false, error: 'reason_required' })
  expect(nextStatus('assigned', 'cancel', 'passenger', '   ')).toEqual({ ok: false, error: 'reason_required' })
})

test('final states allow nothing', () => {
  expect([...FINAL_STATUSES].sort()).toEqual(['cancelled', 'completed', 'expired'])
  for (const s of FINAL_STATUSES) for (const a of ACTORS) expect(allowedEvents(s, a)).toEqual([])
})

test('a driver on an assigned ride can arrive or cancel', () => expect(allowedEvents('assigned', 'driver')).toEqual(['arrive', 'cancel']))
