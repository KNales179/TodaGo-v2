// A ride and its event log (spec §13). One `status`, changed only through transition().
import type { BookingType, FareQuote, LngLat, RideEvent, RideStatus, Zone } from '@todago/core'
import mongoose from 'mongoose'

/** Statuses a passenger can hold only one of at a time. */
export const ACTIVE_STATUSES: readonly RideStatus[] = ['requested', 'assigned', 'arrived', 'on_trip', 'awaiting_payment']
/** Statuses that hold a driver's seats. */
export const SEATED_STATUSES: readonly RideStatus[] = ['assigned', 'arrived', 'on_trip']

const place = new mongoose.Schema({ point: { type: [Number], required: true }, label: { type: String, required: true } }, { _id: false })
const stop = new mongoose.Schema(
  { id: { type: String, required: true }, kind: { type: String, enum: ['pickup', 'dropoff'], required: true }, point: [Number], label: String, doneAt: { type: Date, default: null } },
  { _id: false },
)

const schema = new mongoose.Schema({
  kind: { type: String, enum: ['CLASSIC', 'GROUP', 'SOLO', 'WALK_IN'], required: true },
  status: { type: String, required: true },
  passengerId: { type: mongoose.Schema.Types.ObjectId, default: null },
  /** Set to passengerId while the ride is active and removed when it ends: a unique index keeps one active ride per passenger. */
  passengerActive: { type: mongoose.Schema.Types.ObjectId, default: undefined },
  driverId: { type: mongoose.Schema.Types.ObjectId, default: null },
  partySize: { type: Number, required: true },
  seats: { type: Number, default: 0 },
  pickup: { type: place, required: true },
  dropoff: { type: place, default: null },
  route: { type: [[Number]], default: [] },
  distanceM: { type: Number, default: 0 },
  todaId: { type: mongoose.Schema.Types.ObjectId, default: null },
  zone: { type: String, default: 'FAR' },
  fare: { type: mongoose.Schema.Types.Mixed, default: null },
  faresVersion: { type: Number, required: true },
  quoteId: { type: mongoose.Schema.Types.ObjectId, default: null },
  payment: {
    method: { type: String, enum: ['cash', 'gcash'], required: true },
    gcash: { type: new mongoose.Schema({ number: String }, { _id: false }), default: null },
    claimedAt: { type: Date, default: null },
    confirmedAt: { type: Date, default: null },
  },
  bookedFor: { type: new mongoose.Schema({ name: String, phone: String }, { _id: false }), default: null },
  stops: { type: [stop], default: [] },
  offeredTo: { type: [mongoose.Schema.Types.ObjectId], default: [] },
  skippedBy: { type: [mongoose.Schema.Types.ObjectId], default: [] },
  requestedAt: { type: Date, required: true },
  acceptedAt: { type: Date, default: null },
  finishedAt: { type: Date, default: null },
  cancelReason: { type: String, default: null },
  /** Walk-ins: metres measured from the driver's fixes, and the last fix used. */
  meterM: { type: Number, default: null },
  meterLastFix: { type: mongoose.Schema.Types.Mixed, default: null },
})
schema.index({ passengerActive: 1 }, { unique: true, partialFilterExpression: { passengerActive: { $exists: true } } })
schema.index({ passengerId: 1, _id: -1 })
schema.index({ driverId: 1, status: 1 })
schema.index({ status: 1, requestedAt: 1 })
export const Booking = mongoose.model('Booking', schema)

const eventSchema = new mongoose.Schema({
  bookingId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  from: { type: String, default: null },
  to: { type: String, required: true },
  event: { type: String, required: true },
  actorKind: { type: String, required: true },
  actorId: { type: mongoose.Schema.Types.ObjectId, default: null },
  reason: { type: String, default: null },
  at: { type: Date, required: true },
})
export const BookingEvent = mongoose.model('BookingEvent', eventSchema)

export interface StopDoc {
  id: string
  kind: 'pickup' | 'dropoff'
  point: LngLat
  label: string
  doneAt: Date | null
}
export interface BookingDoc {
  _id: mongoose.Types.ObjectId
  kind: BookingType
  status: RideStatus
  passengerId: mongoose.Types.ObjectId | null
  driverId: mongoose.Types.ObjectId | null
  partySize: number
  seats: number
  pickup: { point: LngLat; label: string }
  dropoff: { point: LngLat; label: string } | null
  route: LngLat[]
  distanceM: number
  todaId: mongoose.Types.ObjectId | null
  zone: Zone
  fare: FareQuote | null
  faresVersion: number
  payment: { method: 'cash' | 'gcash'; gcash: { number: string } | null; claimedAt: Date | null; confirmedAt: Date | null }
  bookedFor: { name: string; phone: string } | null
  stops: StopDoc[]
  offeredTo: mongoose.Types.ObjectId[]
  skippedBy: mongoose.Types.ObjectId[]
  requestedAt: Date
  acceptedAt: Date | null
  finishedAt: Date | null
  cancelReason: string | null
  meterM: number | null
  meterLastFix: { point: LngLat; accuracyM: number; at: Date } | null
}
export type EventName = RideEvent | 'book' | 'walk_in'
