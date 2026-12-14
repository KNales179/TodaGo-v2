export const CORE_VERSION = '0.1.0'

export type { LngLat } from './geo/types.ts'
export { distanceToLineM, haversineM, lineLengthM } from './geo/distance.ts'
export { assembleRings, pointInBoundary, type Ring } from './geo/boundary.ts'
export { angleDiffDeg, bearingDeg, distM } from './geo/bearing.ts'

export type { BookingType, DiscountKind, FareConfig, FareInput, FareQuote, FareResult, FareRule } from './fare/types.ts'
export { DEFAULT_FARE_CONFIG } from './fare/defaults.ts'
export { quoteFare } from './fare/quote.ts'

export { allowedEvents, FINAL_STATUSES, nextStatus, type Actor, type RideEvent, type RideStatus, type TransitionResult } from './lifecycle/lifecycle.ts'

export type { TodaLine, TodaMatch, Zone } from './toda/types.ts'
export { MATCH } from './toda/constants.ts'
export { matchToda } from './toda/match.ts'
export { driverZone } from './toda/driver-zone.ts'

export {
  DISPATCH,
  eligibleDrivers,
  offerPhase,
  offerTargets,
  seatsNeeded,
  type DriverState,
  type OfferPhase,
  type RideRequest,
} from './dispatch/dispatch.ts'
