// Which GPS fixes the driver's phone sends (spec §14): one every 5 s or every 20 m moved, never one worse than 100 m.
import { haversineM, type LngLat } from '@todago/core'

export const FIX_EVERY_MS = 5000
export const FIX_EVERY_M = 20
export const MAX_FIX_ACCURACY_M = 100

export interface PhoneFix {
  point: LngLat
  accuracyM: number
  at: number
}

export class FixGate {
  private last: PhoneFix | null = null

  /** True when this fix should be sent; it then becomes the one later fixes are measured from. */
  accept(fix: PhoneFix): boolean {
    if (!(fix.accuracyM <= MAX_FIX_ACCURACY_M)) return false
    const l = this.last
    if (l && fix.at - l.at < FIX_EVERY_MS && haversineM(l.point[0], l.point[1], fix.point[0], fix.point[1]) < FIX_EVERY_M) return false
    this.last = fix
    return true
  }
}
