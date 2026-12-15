// Fixes from the stage 4 final review, each pinned by a test that failed first.
import type { OfferOut } from '@todago/contracts'
import { describe, expect, it } from 'vitest'
import { liveOffers } from '../src/features/driver/offers.logic.ts'
import { rideLocal, type RideLocal } from '../src/features/ride/ride.logic.ts'
import { isAuthRefused, liveAuth } from '../src/lib/live/socket.ts'

describe('socket auth after an idle token expiry', () => {
  it('reads the token at each (re)connect, not once at creation', () => {
    let token = 'A1'
    const auth = liveAuth(() => token)
    const seen: unknown[] = []
    auth((d) => seen.push(d))
    token = 'A2' // refreshed while the socket was away
    auth((d) => seen.push(d))
    expect(seen).toEqual([{ token: 'A1' }, { token: 'A2' }])
  })

  it("knows the server's refusal of an expired token, and nothing else, means refresh and reconnect", () => {
    expect(isAuthRefused(new Error('unauthenticated'))).toBe(true)
    expect(isAuthRefused(new Error('account_banned'))).toBe(false)
    expect(isAuthRefused(new Error('xhr poll error'))).toBe(false)
  })
})

describe('ride screen state belongs to one ride', () => {
  it('a new ride id starts fresh: not rated, no cancel card, no old error', () => {
    const a: RideLocal = { id: 'A', rated: true, cancelling: true, error: 'Too slow' }
    expect(rideLocal(a, 'A')).toBe(a)
    expect(rideLocal(a, 'B')).toEqual({ id: 'B', rated: false, cancelling: false, error: null })
  })
})

describe('expired offers', () => {
  it('disappear on their own once their time is up', () => {
    const now = Date.parse('2026-12-14T08:00:00Z')
    const o = (id: string, inMs: number) => ({ bookingId: id, expiresAt: new Date(now + inMs).toISOString() }) as OfferOut
    expect(liveOffers([o('a', 5000), o('b', 0), o('c', -1000)], now).map((x) => x.bookingId)).toEqual(['a'])
    expect(liveOffers(undefined, now)).toEqual([])
  })
})
