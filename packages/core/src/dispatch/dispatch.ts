// Which drivers see a new ride, and when (docs/spec/rules.md §5).
import type { BookingType } from '../fare/types.ts'
import { angleDiffDeg, bearingDeg, distM } from '../geo/bearing.ts'
import type { LngLat } from '../geo/types.ts'
import type { Zone } from '../toda/types.ts'

export const DISPATCH = {
  TODA_WINDOW_MS: 45_000,
  EXPIRE_MS: 300_000,
  DRIVER_STALE_MS: 60_000,
  NEAR_PICKUP_M: 3_000,
  HEADING_MAX_DEG: 90,
  /** Closer than this to its next drop-off, a driver's heading is ignored. */
  AT_STOP_M: 30,
} as const

export interface DriverState {
  id: string
  online: boolean
  banned: boolean
  lastSeenAt: Date
  pos: LngLat
  capacityTotal: 4 | 6
  capacityUsed: number
  lockedSolo: boolean
  /** Set by the server from the driver's position (driverZone), never by the phone. */
  zoneTodaId: string | null
  /** Next drop-off of riders already aboard or assigned; null when the trike is empty. */
  nextDropoff: LngLat | null
}

export interface RideRequest {
  bookingType: BookingType
  partySize: number
  pickup: LngLat
  dest: LngLat
  todaId: string | null
  zone: Zone
  requestedAt: Date
}

export type OfferPhase = 'toda_members' | 'everyone' | 'expire'

export function seatsNeeded(ride: RideRequest, driver: DriverState): number {
  if (ride.bookingType === 'SOLO') return driver.capacityTotal
  if (ride.bookingType === 'GROUP') return ride.partySize
  return 1
}

// Checks are written as "pass only if within the limit" (!(x <= max)), so a NaN position or an
// Invalid Date fails them instead of slipping through.
function isEligible(ride: RideRequest, d: DriverState, now: Date): boolean {
  if (!d.online || d.banned || d.lockedSolo) return false
  // A lastSeenAt in the future (phone clock ahead) counts as fresh.
  if (!(now.getTime() - d.lastSeenAt.getTime() < DISPATCH.DRIVER_STALE_MS)) return false
  if (ride.bookingType === 'SOLO' && d.capacityUsed > 0) return false
  if (d.capacityTotal - d.capacityUsed < seatsNeeded(ride, d)) return false
  if (!(distM(d.pos, ride.pickup) <= DISPATCH.NEAR_PICKUP_M)) return false
  // At (or right by) its next drop-off the driver has no heading yet, so any direction fits.
  if (d.nextDropoff && !(distM(d.pos, d.nextDropoff) < DISPATCH.AT_STOP_M)) {
    const rideHeading = bearingDeg(ride.pickup, ride.dest)
    const driverHeading = bearingDeg(d.pos, d.nextDropoff)
    if (!(angleDiffDeg(rideHeading, driverHeading) <= DISPATCH.HEADING_MAX_DEG)) return false
  }
  return true
}

/** Drivers who could take this ride, nearest to the pickup first. */
export function eligibleDrivers(ride: RideRequest, drivers: DriverState[], now: Date): DriverState[] {
  return drivers
    .filter((d) => isEligible(ride, d, now))
    .map((d) => ({ d, m: distM(d.pos, ride.pickup) }))
    .sort((a, b) => a.m - b.m)
    .map((x) => x.d)
}

/** TODA members get the ride first for 45 s, then every eligible driver; after 5 min it expires. */
export function offerPhase(ride: RideRequest, now: Date): OfferPhase {
  const age = now.getTime() - ride.requestedAt.getTime()
  // An Invalid Date gives NaN: expire rather than offer forever.
  if (!(age < DISPATCH.EXPIRE_MS)) return 'expire'
  const todaRide = ride.todaId !== null && (ride.zone === 'INTODA' || ride.zone === 'NEARTODA')
  return todaRide && age < DISPATCH.TODA_WINDOW_MS ? 'toda_members' : 'everyone'
}

export function offerTargets(ride: RideRequest, drivers: DriverState[], now: Date): DriverState[] {
  const phase = offerPhase(ride, now)
  if (phase === 'expire') return []
  const eligible = eligibleDrivers(ride, drivers, now)
  return phase === 'toda_members' ? eligible.filter((d) => d.zoneTodaId === ride.todaId) : eligible
}
