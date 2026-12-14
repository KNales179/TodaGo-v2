// A server quote (spec §13): the route options and fares a booking will use, valid for 10 minutes.
import type { FareQuote, LngLat, Zone } from '@todago/core'
import mongoose from 'mongoose'

export const QUOTE_TTL_MS = 600_000

const place = new mongoose.Schema({ point: { type: [Number], required: true }, label: { type: String, required: true } }, { _id: false })

const schema = new mongoose.Schema({
  passengerId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  pickup: { type: place, required: true },
  dropoff: { type: place, required: true },
  bookingType: { type: String, required: true },
  partySize: { type: Number, required: true },
  options: { type: [mongoose.Schema.Types.Mixed], required: true },
  faresVersion: { type: Number, required: true },
  todaId: { type: mongoose.Schema.Types.ObjectId, default: null },
  zone: { type: String, required: true },
  expiresAt: { type: Date, required: true },
  usedAt: { type: Date, default: null },
})
// Removed a day after expiry, so a late booking still gets `quote_expired` rather than `not_found`.
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 86_400 })
export const Quote = mongoose.model('Quote', schema)

export interface QuoteOption {
  index: number
  distanceM: number
  via: string | null
  coords: LngLat[]
  fare: FareQuote
}
export interface QuoteDoc {
  _id: mongoose.Types.ObjectId
  passengerId: mongoose.Types.ObjectId
  pickup: { point: LngLat; label: string }
  dropoff: { point: LngLat; label: string }
  bookingType: 'CLASSIC' | 'GROUP' | 'SOLO'
  partySize: number
  options: QuoteOption[]
  faresVersion: number
  todaId: mongoose.Types.ObjectId | null
  zone: Zone
  expiresAt: Date
  usedAt: Date | null
}
