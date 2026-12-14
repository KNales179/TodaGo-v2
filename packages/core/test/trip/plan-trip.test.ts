import { expect, test } from 'vitest'
import { legRoute, planTrip } from '../../src/index.ts'
import { at, CENTRE, pack } from './load-lucena.ts'

test('outside Lucena', () => expect(planTrip(pack, [121.0, 14.6], CENTRE)).toEqual({ kind: 'outside' }))

test('a trip across town has the usual route first and at most 2 alternatives', () => {
  const p = planTrip(pack, CENTRE, at('SM City Lucena'))
  if (p.kind !== 'route') throw new Error(p.kind)
  expect(p.options.length).toBeGreaterThanOrEqual(1)
  expect(p.options.length).toBeLessThanOrEqual(3)
  expect(p.options[0].distanceM).toBe(p.distanceM)
  for (const o of p.options) expect(o.coords[0]).toEqual(p.pickup)
  expect(p.dropoff).toEqual(p.coords.at(-1))
})

test('legRoute falls back to a straight line when no road is near', () => {
  const l = legRoute(pack, [121.7, 13.85], [121.71, 13.85])
  expect(l.coords.length).toBe(2)
  expect(l.distanceM).toBeGreaterThan(1000)
})

test('legRoute follows the road between two fixes on it', () => {
  const p = planTrip(pack, CENTRE, at('SM City Lucena'))
  if (p.kind !== 'route') throw new Error(p.kind)
  const a = p.coords[0]
  const b = p.coords[Math.min(5, p.coords.length - 1)]
  expect(legRoute(pack, a, b).coords.length).toBeGreaterThanOrEqual(2)
})
