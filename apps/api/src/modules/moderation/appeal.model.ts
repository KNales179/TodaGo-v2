// An appeal against a ban or suspension (spec §13; kept roles, types and statuses).
import type { AppealOut } from '@todago/contracts'
import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  accountId: { type: mongoose.Schema.Types.ObjectId, required: true },
  role: { type: String, enum: ['passenger', 'driver'], required: true },
  type: { type: String, enum: ['ban', 'suspend'], required: true },
  restrictionReason: { type: String, default: null },
  text: { type: String, required: true },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  decidedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
  note: { type: String, default: null },
  at: { type: Date, required: true },
  decidedAt: { type: Date, default: null },
})
// One pending appeal per account, even when two are sent at once.
schema.index({ accountId: 1 }, { unique: true, partialFilterExpression: { status: 'pending' } })
export const Appeal = mongoose.model('Appeal', schema)

export interface AppealDoc {
  _id: mongoose.Types.ObjectId
  accountId: mongoose.Types.ObjectId
  role: AppealOut['role']
  type: AppealOut['type']
  restrictionReason: string | null
  text: string
  status: AppealOut['status']
  note: string | null
  at: Date
  decidedAt: Date | null
}

export const toAppealOut = (a: AppealDoc): AppealOut => ({
  id: String(a._id),
  accountId: String(a.accountId),
  role: a.role,
  type: a.type,
  restrictionReason: a.restrictionReason,
  text: a.text,
  status: a.status,
  note: a.note,
  at: a.at.toISOString(),
  decidedAt: a.decidedAt ? a.decidedAt.toISOString() : null,
})
