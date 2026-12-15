// One bot driver's progress on one ride (spec §16), so a server restart carries on where it was.
import type { LngLat } from '@todago/core'
import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  bookingId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
  botId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
  phase: { type: String, enum: ['to_pickup', 'at_pickup', 'on_trip', 'paying'], required: true },
  /** The road the bot follows in this phase: to the pickup, then the ride's route. */
  path: { type: [[Number]], default: [] },
  phaseAt: { type: Date, required: true },
})
export const BotRun = mongoose.model('BotRun', schema)

export interface BotRunDoc {
  _id: mongoose.Types.ObjectId
  bookingId: mongoose.Types.ObjectId
  botId: mongoose.Types.ObjectId
  phase: 'to_pickup' | 'at_pickup' | 'on_trip' | 'paying'
  path: LngLat[]
  phaseAt: Date
}
