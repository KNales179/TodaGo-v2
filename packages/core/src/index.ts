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

// Offline routing and search, ported from Sakto.
export { route, type Route, type RoutePart } from './routing/astar.ts'
export { decodeGraph, encodeGraph, type Graph, type GraphInput } from './routing/graph-format.ts'
export { buildSnapIndex, snap, snapPickup, type Snap, type SnapIndex } from './routing/snap.ts'
export { nameLookup, type RoadNames } from './routing/names.ts'
export { routeOptions, type RouteOption } from './routing/options.ts'
export { buildSearch, normalize, type Place, type PlaceSearch } from './search/places.ts'
export { categoryOf, categoryLabel, CATEGORIES, type Category, type Group } from './places/categories.ts'
export { quoteTrip, type TripQuoteResult } from './trip/quote-trip.ts'
export { legRoute, loadPack, planTrip, type LoadedPack, type TripPlan, type WayToGo } from './trip/plan-trip.ts'
export { OFF_PLAN_FIXES, OFF_PLAN_M, PlanWatch } from './trip/plan-watch.ts'
export { acceptFix, classifyFix, MAX_ACCURACY_M, MAX_SPEED_MS, TripTracker, type Fix, type FixKind, type Leg } from './trip/track.ts'

// The town pack on the device (download, check, staged swap), ported from Sakto.
export {
  checkUpdate,
  deletePack,
  downloadPack,
  fetchManifest,
  FRESH,
  installedPack,
  packBytes,
  readPackFile,
  type PackArea,
  type PackDeps,
  type PackManifest,
  type PackStorage,
} from './pack/store.ts'
export * from './schedule/schedule.ts'
