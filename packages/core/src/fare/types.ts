export type BookingType = 'CLASSIC' | 'GROUP' | 'SOLO' | 'WALK_IN'
export type DiscountKind = 'senior' | 'pwd' | 'student'

export interface FareRule {
  /** Kilometres covered by the base fare. */
  baseKm: number
  baseFare: number
  /** Pesos for each extra kilometre or part of one. */
  addlPerKm: number
  chargeMode: 'per_passenger' | 'per_trip'
  /** Trips up to shortKm cost shortFare flat (SOLO only). */
  shortKm?: number
  shortFare?: number
}

export interface FareConfig {
  regular: FareRule
  special: FareRule
  discounts: { enabled: boolean; percent: number; appliesTo: DiscountKind[] }
}

export interface FareInput {
  bookingType: BookingType
  distanceKm: number
  /** GROUP only: 2–5. Ignored for the other types. */
  partySize?: number
  /** The booking account holder's discount, if any. */
  discount?: { kind: DiscountKind; approved: boolean; validUntil: Date } | null
  now: Date
}

export interface FareQuote {
  rule: 'regular' | 'special'
  bookingType: BookingType
  distanceKm: number
  billableExtraKm: number
  partySize: number
  perPassenger: number
  subtotal: number
  discountPct: number
  discountAmount: number
  total: number
}

export type FareResult = { ok: true; quote: FareQuote } | { ok: false; error: 'invalid_distance' | 'invalid_party_size' }
