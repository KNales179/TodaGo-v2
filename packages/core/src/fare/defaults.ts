import type { FareConfig } from './types.ts'

/** Lucena TODA fares kept from the old system (docs/spec/rules.md §2). */
export const DEFAULT_FARE_CONFIG: FareConfig = {
  regular: { baseKm: 2, baseFare: 20, addlPerKm: 5, chargeMode: 'per_passenger' },
  special: { baseKm: 2, baseFare: 60, addlPerKm: 10, chargeMode: 'per_trip', shortKm: 1, shortFare: 30 },
  discounts: { enabled: true, percent: 20, appliesTo: ['senior', 'pwd', 'student'] },
}
