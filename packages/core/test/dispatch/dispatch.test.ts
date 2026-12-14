import { describe, expect, test } from 'vitest'
import { eligibleDrivers, offerPhase, offerTargets, seatsNeeded, type DriverState, type RideRequest } from '../../src/index.ts'

const t0 = new Date('2026-12-14T08:00:00Z')
const at = (s: number) => new Date(t0.getTime() + s * 1000)

const ride = (over: Partial<RideRequest> = {}): RideRequest => ({
  bookingType: 'CLASSIC',
  partySize: 1,
  pickup: [121.6002, 13.93],
  dest: [121.615, 13.931],
  todaId: 'A',
  zone: 'INTODA',
  requestedAt: t0,
  ...over,
})

const driver = (over: Partial<DriverState> = {}): DriverState => ({
  id: 'd1',
  online: true,
  banned: false,
  lastSeenAt: t0,
  pos: [121.6048, 13.93], // ~500 m east of pickup
  capacityTotal: 4,
  capacityUsed: 0,
  lockedSolo: false,
  zoneTodaId: null,
  nextDropoff: null,
  ...over,
})

const ids = (r: RideRequest, ds: DriverState[], now = t0) => eligibleDrivers(r, ds, now).map((d) => d.id)

describe('eligibleDrivers', () => {
  test('base driver is eligible', () => expect(ids(ride(), [driver()])).toEqual(['d1']))
  test('offline is excluded', () => expect(ids(ride(), [driver({ online: false })])).toEqual([]))
  test('banned is excluded', () => expect(ids(ride(), [driver({ banned: true })])).toEqual([]))
  test('solo-locked is excluded', () => expect(ids(ride(), [driver({ lockedSolo: true })])).toEqual([]))
  test('stale (61 s) is excluded', () => expect(ids(ride(), [driver()], at(61))).toEqual([]))
  test('3.1 km away is excluded', () => expect(ids(ride(), [driver({ pos: [121.629, 13.93] })])).toEqual([]))
  test('full trike is excluded', () => expect(ids(ride(), [driver({ capacityUsed: 4 })])).toEqual([]))
  test('future lastSeen counts as fresh', () => expect(ids(ride(), [driver({ lastSeenAt: at(5) })])).toEqual(['d1']))
  test('group of 3 does not fit 2 free seats', () =>
    expect(ids(ride({ bookingType: 'GROUP', partySize: 3 }), [driver({ capacityUsed: 2 })])).toEqual([]))
  test('group of 3 fits a 6-seat trike with 2 used', () =>
    expect(ids(ride({ bookingType: 'GROUP', partySize: 3 }), [driver({ capacityUsed: 2, capacityTotal: 6 })])).toEqual(['d1']))
  test('solo needs an empty trike', () => {
    expect(ids(ride({ bookingType: 'SOLO' }), [driver({ capacityUsed: 1 })])).toEqual([])
    expect(ids(ride({ bookingType: 'SOLO' }), [driver()])).toEqual(['d1'])
  })
  test('heading against current riders is excluded', () =>
    expect(ids(ride(), [driver({ capacityUsed: 1, nextDropoff: [121.59, 13.93] })])).toEqual([]))
  test('heading with current riders is included', () =>
    expect(ids(ride(), [driver({ capacityUsed: 1, nextDropoff: [121.63, 13.9305] })])).toEqual(['d1']))
  test('nearest first', () =>
    expect(ids(ride(), [driver({ id: 'far', pos: [121.6085, 13.93] }), driver({ id: 'near', pos: [121.603, 13.93] })])).toEqual(['near', 'far']))
})

test('seatsNeeded', () => {
  expect(seatsNeeded(ride(), driver())).toBe(1)
  expect(seatsNeeded(ride({ bookingType: 'GROUP', partySize: 4 }), driver())).toBe(4)
  expect(seatsNeeded(ride({ bookingType: 'SOLO' }), driver({ capacityTotal: 6 }))).toBe(6)
})

describe('offerPhase', () => {
  test('TODA members first', () => expect(offerPhase(ride(), at(10))).toBe('toda_members'))
  test('FAR goes to everyone', () => expect(offerPhase(ride({ zone: 'FAR' }), at(10))).toBe('everyone'))
  test('no TODA goes to everyone', () => expect(offerPhase(ride({ todaId: null }), at(10))).toBe('everyone'))
  test('after 45 s, everyone', () => expect(offerPhase(ride(), at(45))).toBe('everyone'))
  test('after 5 min, expire', () => expect(offerPhase(ride(), at(300))).toBe('expire'))
})

describe('offerTargets', () => {
  const ds = [driver({ id: 'member', zoneTodaId: 'A' }), driver({ id: 'other', pos: [121.603, 13.93] })]
  test('only members in the window', () => expect(offerTargets(ride(), ds, at(10)).map((d) => d.id)).toEqual(['member']))
  test('everyone after the window', () => expect(offerTargets(ride(), ds, at(50)).map((d) => d.id)).toEqual(['other', 'member']))
  test('nobody once expired', () => expect(offerTargets(ride(), ds, at(301))).toEqual([]))
})
