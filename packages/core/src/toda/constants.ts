/** TODA matching distances, kept from the old system (docs/spec/rules.md §3). */
export const MATCH = {
  PICKUP_ROUTE_M: 300,
  DEST_ROUTE_M: 250,
  DEST_STOP_M: 200,
  STOP_ANY_DIRECTION_M: 50,
  FORWARD_MAX_DEG: 90,
  INTODA_M: 100,
  NEARTODA_M: 300,
  DRIVER_ZONE_DEFAULT_M: 100,
} as const
