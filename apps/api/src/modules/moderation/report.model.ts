// A report about a ride, by its passenger or its driver (spec §13; kept statuses).
import type { ReportOut } from '@todago/contracts'
import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  bookingId: { type: mongoose.Schema.Types.ObjectId, required: true },
  reporterId: { type: mongoose.Schema.Types.ObjectId, required: true },
  reporterKind: { type: String, enum: ['passenger', 'driver'], required: true },
  againstId: { type: mongoose.Schema.Types.ObjectId, default: null },
  kind: { type: String, required: true },
  text: { type: String, default: null },
  status: { type: String, enum: ['open', 'in_progress', 'resolved', 'dismissed'], default: 'open' },
  note: { type: String, default: null },
  at: { type: Date, required: true },
  closedAt: { type: Date, default: null },
})
// One report per person per ride, even under a double tap.
schema.index({ bookingId: 1, reporterId: 1 }, { unique: true })
schema.index({ status: 1, at: -1 })
export const Report = mongoose.model('Report', schema)

export interface ReportDoc {
  _id: mongoose.Types.ObjectId
  bookingId: mongoose.Types.ObjectId
  reporterId: mongoose.Types.ObjectId
  reporterKind: 'passenger' | 'driver'
  againstId: mongoose.Types.ObjectId | null
  kind: ReportOut['kind']
  text: string | null
  status: ReportOut['status']
  note: string | null
  at: Date
  closedAt: Date | null
}

export const toReportOut = (r: ReportDoc): ReportOut => ({
  id: String(r._id),
  bookingId: String(r.bookingId),
  reporter: r.reporterKind,
  reporterId: String(r.reporterId),
  againstId: r.againstId ? String(r.againstId) : null,
  kind: r.kind,
  text: r.text,
  status: r.status,
  note: r.note,
  at: r.at.toISOString(),
  closedAt: r.closedAt ? r.closedAt.toISOString() : null,
})
