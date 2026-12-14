export const CORE_VERSION = '0.1.0'

export type { LngLat } from './geo/types.ts'
export { distanceToLineM, haversineM, lineLengthM } from './geo/distance.ts'
export { assembleRings, pointInBoundary, type Ring } from './geo/boundary.ts'
export { angleDiffDeg, bearingDeg, distM } from './geo/bearing.ts'
