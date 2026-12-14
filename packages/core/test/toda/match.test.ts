import { describe, expect, test } from 'vitest'
import { driverZone, matchToda, type LngLat } from '../../src/index.ts'
import { todaA, todaB } from '../fixtures/todas.ts'

const IN_PICKUP: LngLat = [121.6002, 13.93] // 22 m from A's terminal
const DEST_ON_LINE: LngLat = [121.615, 13.931] // 111 m off the line

describe('matchToda', () => {
  test('in TODA', () => expect(matchToda(IN_PICKUP, DEST_ON_LINE, [todaA()])).toEqual({ todaId: 'A', candidateIds: ['A'], zone: 'INTODA' }))
  test('near TODA', () => expect(matchToda([121.602, 13.93], DEST_ON_LINE, [todaA()])).toMatchObject({ todaId: 'A', zone: 'NEARTODA' }))
  test('on line but far from terminal', () => expect(matchToda([121.61, 13.93], DEST_ON_LINE, [todaA()])).toMatchObject({ todaId: 'A', zone: 'FAR' }))
  test('pickup off line', () => expect(matchToda([121.605, 13.934], DEST_ON_LINE, [todaA()])).toEqual({ todaId: null, candidateIds: [], zone: 'FAR' }))
  test('forward served stop', () => expect(matchToda(IN_PICKUP, [121.611, 13.9343], [todaA()]).todaId).toBe('A'))
  test('backward served stop', () => expect(matchToda(IN_PICKUP, [121.609, 13.9343], [todaA()]).todaId).toBeNull())
  test('very close stop, any direction', () => expect(matchToda(IN_PICKUP, [121.6097, 13.9327], [todaA()]).todaId).toBe('A'))
  test('closest terminal wins', () =>
    expect(matchToda([121.6098, 13.93], DEST_ON_LINE, [todaA(), todaB()])).toEqual({ todaId: 'B', candidateIds: ['B', 'A'], zone: 'INTODA' }))
  test('inactive skipped', () => expect(matchToda(IN_PICKUP, DEST_ON_LINE, [todaA({ active: false })]).todaId).toBeNull())
  test('ignores degenerate lines', () =>
    expect(matchToda(IN_PICKUP, DEST_ON_LINE, [todaA({ lines: [[], [[121.6, 13.93]]] })])).toEqual({ todaId: null, candidateIds: [], zone: 'FAR' }))
  test('no todas at all', () => expect(matchToda(IN_PICKUP, DEST_ON_LINE, [])).toEqual({ todaId: null, candidateIds: [], zone: 'FAR' }))
})

describe('driverZone', () => {
  test('default radius', () => expect(driverZone([121.6005, 13.93], [todaA()])).toBe('A'))
  test('outside', () => expect(driverZone([121.602, 13.93], [todaA({ radiusMeters: 0 })])).toBeNull())
  test('custom radius', () => expect(driverZone([121.602, 13.93], [todaA({ radiusMeters: 250 })])).toBe('A'))
  test('inactive TODA is not a zone', () => expect(driverZone([121.6005, 13.93], [todaA({ active: false })])).toBeNull())
  test('nearest terminal wins when zones overlap', () =>
    expect(driverZone([121.6095, 13.93], [todaA({ radiusMeters: 2000 }), todaB()])).toBe('B'))
})
