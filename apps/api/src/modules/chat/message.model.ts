// One chat message in a ride's conversation (spec §13).
import type { MessageOut } from '@todago/contracts'
import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  bookingId: { type: mongoose.Schema.Types.ObjectId, required: true },
  senderId: { type: mongoose.Schema.Types.ObjectId, required: true },
  senderKind: { type: String, enum: ['passenger', 'driver'], required: true },
  text: { type: String, required: true },
  at: { type: Date, required: true },
})
schema.index({ bookingId: 1, _id: -1 })
export const Message = mongoose.model('Message', schema)

export interface MessageDoc {
  _id: mongoose.Types.ObjectId
  bookingId: mongoose.Types.ObjectId
  senderId: mongoose.Types.ObjectId
  senderKind: 'passenger' | 'driver'
  text: string
  at: Date
}

export const toMessageOut = (m: MessageDoc): MessageOut => ({ id: String(m._id), bookingId: String(m.bookingId), from: m.senderKind, text: m.text, at: m.at.toISOString() })
