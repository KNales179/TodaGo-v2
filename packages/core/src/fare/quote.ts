import { DEFAULT_FARE_CONFIG } from './defaults.ts'
import type { FareConfig, FareInput, FareResult } from './types.ts'

const GROUP_MIN = 2
const GROUP_MAX = 5

/**
 * The fare for one booking, computed once and saved on it (docs/spec/rules.md §2).
 * The discount comes off one share only: the account holder's.
 */
export function quoteFare(input: FareInput, cfg: FareConfig = DEFAULT_FARE_CONFIG): FareResult {
  const { bookingType, distanceKm } = input
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return { ok: false, error: 'invalid_distance' }

  let partySize = 1
  if (bookingType === 'GROUP') {
    const n = input.partySize ?? 0
    if (!Number.isInteger(n) || n < GROUP_MIN || n > GROUP_MAX) return { ok: false, error: 'invalid_party_size' }
    partySize = n
  }

  const isSolo = bookingType === 'SOLO'
  const rule = isSolo ? cfg.special : cfg.regular
  const billableExtraKm = Math.ceil(Math.max(0, distanceKm - rule.baseKm))
  const isShort = rule.shortKm !== undefined && rule.shortFare !== undefined && distanceKm <= rule.shortKm
  const fare = isShort ? rule.shortFare! : rule.baseFare + billableExtraKm * rule.addlPerKm

  const perPassenger = fare
  const subtotal = rule.chargeMode === 'per_passenger' ? fare * partySize : fare

  const d = input.discount
  const discounted =
    cfg.discounts.enabled && !!d && d.approved && d.validUntil.getTime() > input.now.getTime() && cfg.discounts.appliesTo.includes(d.kind)
  const discountPct = discounted ? cfg.discounts.percent : 0
  // One share: a passenger's fare when charged per passenger, the whole trip when per trip.
  const discountAmount = Math.round((fare * discountPct) / 100)

  return {
    ok: true,
    quote: {
      rule: isSolo ? 'special' : 'regular',
      bookingType,
      distanceKm,
      billableExtraKm,
      partySize,
      perPassenger,
      subtotal,
      discountPct,
      discountAmount,
      total: subtotal - discountAmount,
    },
  }
}
