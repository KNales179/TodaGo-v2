// During a planned trip, Sakto notices when the ride leaves the planned route, so the rider knows why the fare
// so far differs from the plan.
import { describe, expect, it } from 'vitest'
import { PlanWatch } from '../../src/trip/plan-watch.ts'
import { DLAT, DLON, LAT0, LON0 } from '../routing/fixtures.ts'

// The plan runs 1 km east; `at(x, y)` is x hundred metres along it and y hundred metres to its north.
const plan: [number, number][] = [
  [LON0, LAT0],
  [LON0 + 10 * DLON, LAT0],
]
const at = (x: number, y = 0): [number, number] => [LON0 + x * DLON, LAT0 + y * DLAT]

describe('PlanWatch', () => {
  it('stays on the plan while the ride follows it, GPS wobble included', () => {
    const w = new PlanWatch(plan)
    for (const p of [at(0), at(1, 0.3), at(2, -0.4), at(3, 0.5), at(4)]) expect(w.add(p)).toBe(false)
  })

  it('one stray fix is not a different road', () => {
    const w = new PlanWatch(plan)
    w.add(at(0))
    expect(w.add(at(1, 1.5))).toBe(false)
    expect(w.add(at(2))).toBe(false)
    expect(w.add(at(3, 1.5))).toBe(false)
    expect(w.left).toBe(false)
  })

  it('two fixes in a row away from the plan mean a different road', () => {
    const w = new PlanWatch(plan)
    w.add(at(0))
    w.add(at(1))
    expect(w.add(at(2, 1.2))).toBe(false)
    expect(w.add(at(3, 1.5))).toBe(true)
  })

  it('stays marked after the ride rejoins the plan', () => {
    const w = new PlanWatch(plan)
    for (const p of [at(0), at(2, 2), at(4, 2), at(6), at(8)]) w.add(p)
    expect(w.left).toBe(true)
  })

  it('does not count the walk to the planned route before the ride reaches it', () => {
    // The plan starts on the nearest main road; the rider may start the trip from a lane 200 m away.
    const w = new PlanWatch(plan)
    expect(w.add(at(0, 2))).toBe(false)
    expect(w.add(at(0, 1.5))).toBe(false)
    expect(w.add(at(0.5, 0.3))).toBe(false)
    expect(w.add(at(2))).toBe(false)
    expect(w.left).toBe(false)
  })
})
