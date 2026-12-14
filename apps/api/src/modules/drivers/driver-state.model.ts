// A driver's live state (spec §13): online, last fix, server-computed zone, and seats counted atomically.
import type { DriverStateOut } from '@todago/contracts'
import type { LngLat } from '@todago/core'
import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  driverId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
  online: { type: Boolean, default: false },
  lastSeenAt: { type: Date, default: null },
  location: { type: { type: String, enum: ['Point'] }, coordinates: { type: [Number], default: undefined } },
  accuracyM: { type: Number, default: null },
  /** Set by the server from the driver's position (core driverZone), never by the phone. */
  zoneTodaId: { type: mongoose.Schema.Types.ObjectId, default: null },
  capacityTotal: { type: Number, enum: [4, 6], required: true },
  capacityUsed: { type: Number, default: 0 },
  soloBookingId: { type: mongoose.Schema.Types.ObjectId, default: null },
  stopOrder: { type: [String], default: [] },
  /** The last accepted fix's time (throttle) — the position is `location`. */
  lastFixAt: { type: Date, default: null },
  /** When seats last changed; the sweep's seat repair leaves recent changes alone. */
  seatsChangedAt: { type: Date, default: null },
})
schema.index({ location: '2dsphere' })
export const DriverStateModel = mongoose.model('DriverState', schema)

export interface DriverStateDoc {
  _id: mongoose.Types.ObjectId
  driverId: mongoose.Types.ObjectId
  online: boolean
  lastSeenAt: Date | null
  location?: { type: 'Point'; coordinates: LngLat } | null
  accuracyM: number | null
  zoneTodaId: mongoose.Types.ObjectId | null
  capacityTotal: 4 | 6
  capacityUsed: number
  soloBookingId: mongoose.Types.ObjectId | null
  stopOrder: string[]
  lastFixAt: Date | null
  seatsChangedAt?: Date | null
}

export const toDriverStateOut = (s: DriverStateDoc): DriverStateOut => ({
  online: s.online,
  lastSeenAt: s.lastSeenAt ? s.lastSeenAt.toISOString() : null,
  point: s.location?.coordinates ? [s.location.coordinates[0]!, s.location.coordinates[1]!] : null,
  zoneTodaId: s.zoneTodaId ? String(s.zoneTodaId) : null,
  capacityTotal: s.capacityTotal,
  capacityUsed: s.capacityUsed,
  soloBookingId: s.soloBookingId ? String(s.soloBookingId) : null,
})
