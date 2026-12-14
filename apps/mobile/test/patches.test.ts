import type { BookingOut, MessageOut, OfferOut } from '@todago/contracts'
import { describe, expect, it } from 'vitest'
import { appendMessage, dropOffer, mergeOffers, newerBooking, upsertActive } from '../src/lib/live/patches.ts'

const ride = (status: BookingOut['status'], extra: Partial<BookingOut> = {}) => ({ id: 'b1', status, acceptedAt: null, finishedAt: null, payment: { method: 'cash', gcashNumber: null, claimedAt: null, confirmedAt: null }, ...extra }) as BookingOut
const offer = (bookingId: string) => ({ bookingId, expiresAt: '2026-12-14T08:01:00Z' }) as OfferOut
const msg = (id: string, at: string) => ({ id, bookingId: 'b1', from: 'driver', text: id, at }) as MessageOut

describe('newerBooking', () => {
  it('keeps the ride further along when an older update arrives late (out of order after a reconnect)', () => {
    const onTrip = ride('on_trip')
    expect(newerBooking(onTrip, ride('assigned'))).toBe(onTrip)
    expect(newerBooking(ride('assigned'), onTrip)).toBe(onTrip)
  })

  it('takes the incoming one when nothing is cached or both are at the same stage', () => {
    const b = ride('assigned')
    expect(newerBooking(undefined, b)).toBe(b)
    const later = ride('completed', { payment: { method: 'gcash', gcashNumber: null, claimedAt: '2026-12-14T08:00:00Z', confirmedAt: null } })
    expect(newerBooking(ride('completed'), later)).toBe(later)
  })

  it('every final status outranks every live one, awaiting_payment included', () => {
    for (const fin of ['completed', 'cancelled', 'expired'] as const) {
      const f = ride(fin)
      expect(newerBooking(f, ride('on_trip'))).toBe(f)
      expect(newerBooking(f, ride('awaiting_payment'))).toBe(f)
    }
    const owing = ride('awaiting_payment')
    expect(newerBooking(owing, ride('on_trip'))).toBe(owing)
  })
})

describe('upsertActive', () => {
  it('replaces a ride in the active list, adds a new one, and drops one that finished', () => {
    const list = [ride('assigned'), ride('requested', { id: 'b2' })]
    expect(upsertActive(list, ride('arrived')).map((b) => `${b.id}:${b.status}`)).toEqual(['b1:arrived', 'b2:requested'])
    expect(upsertActive(list, ride('assigned', { id: 'b3' })).map((b) => b.id)).toEqual(['b1', 'b2', 'b3'])
    expect(upsertActive(list, ride('cancelled')).map((b) => b.id)).toEqual(['b2'])
    expect(upsertActive(list, ride('awaiting_payment')).map((b) => `${b.id}:${b.status}`)).toEqual(['b1:awaiting_payment', 'b2:requested'])
    expect(upsertActive(undefined, ride('assigned')).map((b) => b.id)).toEqual(['b1'])
  })

  it('a stale update never moves a ride back in the list', () => {
    expect(upsertActive([ride('on_trip')], ride('assigned'))[0]!.status).toBe('on_trip')
  })
})

describe('offers', () => {
  it('adds once per ride, replaces a repeat, and drops withdrawn ones', () => {
    let l = mergeOffers(undefined, offer('b1'))
    l = mergeOffers(l, offer('b2'))
    l = mergeOffers(l, { ...offer('b1'), fareTotal: 30 } as OfferOut)
    expect(l.map((o) => o.bookingId)).toEqual(['b1', 'b2'])
    expect(l[0]!.fareTotal).toBe(30)
    expect(dropOffer(l, 'b1').map((o) => o.bookingId)).toEqual(['b2'])
    expect(dropOffer(undefined, 'b1')).toEqual([])
  })
})

describe('appendMessage', () => {
  it('ignores a message already shown and keeps time order', () => {
    const l = [msg('m1', '2026-12-14T08:00:00Z'), msg('m3', '2026-12-14T08:02:00Z')]
    expect(appendMessage(l, msg('m3', '2026-12-14T08:02:00Z'))).toBe(l)
    expect(appendMessage(l, msg('m2', '2026-12-14T08:01:00Z')).map((m) => m.id)).toEqual(['m1', 'm2', 'm3'])
    expect(appendMessage(undefined, msg('m1', '2026-12-14T08:00:00Z')).map((m) => m.id)).toEqual(['m1'])
  })
})
