// A planned trip watches for the ride leaving the planned route: the fare follows the road actually taken, and
// the rider should know why it differs from the plan.
import { distanceToLineM } from '../geo/distance.ts'

import type { LngLat as LonLat } from '../geo/types.ts'

/** A kept GPS fix this far from the planned route is off it: further than GPS error plus the road's width. */
export const OFF_PLAN_M = 75
/** This many kept fixes in a row off the route mean a different road, not one stray fix. */
export const OFF_PLAN_FIXES = 2

export class PlanWatch {
  /** The ride has reached the planned route (the plan starts on the main road; the rider may start in a lane). */
  joined = false
  /** The ride has taken a different road. Stays true: the fare already includes it. */
  left = false
  private away = 0

  private plan: LonLat[]

  constructor(plan: LonLat[]) {
    this.plan = plan
  }

  /** Takes a kept fix; returns whether the ride has left the planned route. */
  add(at: LonLat): boolean {
    if (this.left) return true
    if (distanceToLineM(at, this.plan) <= OFF_PLAN_M) {
      this.joined = true
      this.away = 0
    } else if (this.joined && ++this.away >= OFF_PLAN_FIXES) this.left = true
    return this.left
  }
}
