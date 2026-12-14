// Quotes, bookings, offers, stops, walk-ins and payments (spec §13).
import type { FareQuote, LngLat, Zone } from '@todago/core'
import { z } from 'zod'
import { LngLatSchema } from './common.ts'

export const PlaceSchema = z.object({ point: LngLatSchema, label: z.string().trim().min(1).max(120) })
export type Place = z.infer<typeof PlaceSchema>

export const QuoteBody = z.object({
  pickup: PlaceSchema,
  dropoff: PlaceSchema,
  bookingType: z.enum(['CLASSIC', 'GROUP', 'SOLO']),
  /** GROUP only; core decides whether it is 2–5. */
  partySize: z.number().int().min(1).max(9).optional(),
})
export type QuoteBody = z.infer<typeof QuoteBody>

export interface QuoteOptionOut {
  index: number
  distanceM: number
  via: string | null
  coords: LngLat[]
  fare: FareQuote
}
export interface QuoteOut {
  quoteId: string
  expiresAt: string
  faresVersion: number
  todaId: string | null
  zone: Zone
  options: QuoteOptionOut[]
}

export const OnlineBody = z.object({ online: z.boolean() })
/** A GPS fix from the driver's phone. */
export const FixBody = z.object({ point: LngLatSchema, accuracyM: z.number().finite().min(0).max(5000) })
export type FixBody = z.infer<typeof FixBody>

export interface DriverStateOut {
  online: boolean
  lastSeenAt: string | null
  point: LngLat | null
  zoneTodaId: string | null
  capacityTotal: 4 | 6
  capacityUsed: number
  soloBookingId: string | null
}
