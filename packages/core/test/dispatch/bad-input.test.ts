import { expect, test } from 'vitest'
import { eligibleDrivers, matchToda, offerPhase, type DriverState, type RideRequest } from '../../src/index.ts'
import { todaA } from '../fixtures/todas.ts'

const t0 = new Date('2026-12-14T08:00:00Z')
const ride = (over: Partial<RideRequest> = {}): RideRequest => ({
  bookingType: 'CLASSIC', partySize: 1, pickup: [121.6002, 13.93], dest: [121.615, 13.931], todaId: 'A', zone: 'INTODA', requestedAt: t0, ...over,
})
const driver = (over: Partial<DriverState> = {}): DriverState => ({
  id: 'd1', online: true, banned: false, lastSeenAt: t0, pos: [121.6048, 13.93], capacityTotal: 4, capacityUsed: 0,
  lockedSolo: false, zoneTodaId: null, nextDropoff: null, ...over,
})

test('driver with an unknown position is not eligible', () =>
  expect(eligibleDrivers(ride(), [driver({ pos: [NaN, NaN] })], t0)).toEqual([]))
test('driver with an invalid lastSeenAt is not eligible', () =>
  expect(eligibleDrivers(ride(), [driver({ lastSeenAt: new Date('garbage') })], t0)).toEqual([]))
test('ride with an invalid pickup has no eligible drivers', () =>
  expect(eligibleDrivers(ride({ pickup: [NaN, NaN] }), [driver()], t0)).toEqual([]))
test('ride with an invalid requestedAt expires instead of living forever', () =>
  expect(offerPhase(ride({ requestedAt: new Date('garbage') }), t0)).toBe('expire'))
test('pickup with NaN coordinates matches no TODA', () =>
  expect(matchToda([NaN, NaN], [121.615, 13.931], [todaA()])).toEqual({ todaId: null, candidateIds: [], zone: 'FAR' }))
test('destination with NaN coordinates matches no TODA', () =>
  expect(matchToda([121.6002, 13.93], [NaN, 13.931], [todaA()])).toEqual({ todaId: null, candidateIds: [], zone: 'FAR' }))
test('driver standing at its own next drop-off can take a ride in any direction', () =>
  expect(eligibleDrivers(ride({ dest: [121.6002, 13.92] }), [driver({ capacityUsed: 1, nextDropoff: [121.6048, 13.93] })], t0).map((d) => d.id)).toEqual(['d1']))
