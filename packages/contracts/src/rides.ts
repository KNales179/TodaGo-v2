// Quotes, bookings, offers, stops, walk-ins and payments (spec §13).
import type { BookingType, FareQuote, LngLat, RideEvent, RideStatus, Zone } from '@todago/core'
import { z } from 'zod'
import { LngLatSchema, NameSchema, ObjectIdSchema, PhoneSchema } from './common.ts'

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

export const BookBody = z.object({
  quoteId: ObjectIdSchema,
  optionIndex: z.number().int().min(0).max(9),
  payment: z.enum(['cash', 'gcash']),
  /** The total the phone showed; a different server total answers fare_changed. */
  expectTotal: z.number().int().min(0).optional(),
  /** Booking for someone else: the driver sees this name and phone. */
  bookedFor: z.object({ name: NameSchema, phone: PhoneSchema }).optional(),
})
export type BookBody = z.infer<typeof BookBody>
export const CancelBody = z.object({ reason: z.string().trim().min(1, 'A reason is required').max(300) })

export interface StopOut {
  id: string
  bookingId: string
  kind: 'pickup' | 'dropoff'
  point: LngLat
  label: string
  doneAt: string | null
}
export interface PersonOut {
  name: string
  phone: string
}
export interface DriverCardOut extends PersonOut {
  id: string
  plate: string
  trikeColor: string
  rating: number | null
}
export interface BookingOut {
  id: string
  kind: BookingType
  status: RideStatus
  partySize: number
  seats: number
  pickup: Place
  dropoff: Place
  route: LngLat[]
  distanceM: number
  todaId: string | null
  zone: Zone
  fare: FareQuote | null
  faresVersion: number
  payment: { method: 'cash' | 'gcash'; gcashNumber: string | null; claimedAt: string | null; confirmedAt: string | null }
  bookedFor: PersonOut | null
  stops: StopOut[]
  requestedAt: string
  acceptedAt: string | null
  finishedAt: string | null
  cancelReason: string | null
  meterM: number | null
  /** Shown to the passenger and admins. */
  driver: DriverCardOut | null
  /** Shown to the driver and admins: bookedFor when set, otherwise the account's profile. */
  passenger: PersonOut | null
  /** Events the viewer may send now (core allowedEvents). */
  allowed: RideEvent[]
}
export interface BookingEventOut {
  from: RideStatus | null
  to: RideStatus
  event: RideEvent | 'book' | 'walk_in'
  actorKind: 'passenger' | 'driver' | 'admin' | 'system'
  actorId: string | null
  reason: string | null
  at: string
}

/** A ride offered to one driver. */
export interface OfferOut {
  bookingId: string
  kind: BookingType
  partySize: number
  /** Seats this ride takes on this driver's trike. */
  seats: number
  pickup: Place
  dropoff: Place
  distanceM: number
  fareTotal: number
  payment: 'cash' | 'gcash'
  todaId: string | null
  zone: Zone
  /** When the ride expires if nobody accepts. */
  expiresAt: string
}

export const ProgressBody = z.object({ event: z.enum(['arrive', 'board', 'drop_off', 'confirm_paid']) })
export const StopOrderBody = z.object({ stopIds: z.array(z.string().max(40)).max(50) })

export const WalkInBody = z.object({ point: LngLatSchema })
