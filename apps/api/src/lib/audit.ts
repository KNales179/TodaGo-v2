// Every admin action leaves a row (spec §12): who did what to which record, and when.
import type { AuditOut } from '@todago/contracts'
import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true, index: true },
  action: { type: String, required: true },
  targetType: { type: String, required: true },
  targetId: { type: String, required: true },
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
  at: { type: Date, required: true, index: true },
})
export const AuditLog = mongoose.model('AuditLog', schema)

export async function audit(at: Date, actorId: string, action: string, targetType: string, targetId: string, details: Record<string, unknown> = {}): Promise<void> {
  await AuditLog.create({ actorId, action, targetType, targetId, details, at })
}

export interface AuditQuery {
  limit: number
  /** Only rows older than this row id (the "Older" button). */
  before?: string
  /** Only actions starting with this text, taken literally. */
  action?: string
  actorId?: string
}

/** Text for a RegExp that matches it literally. */
export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export async function recentAudit(q: AuditQuery): Promise<AuditOut[]> {
  const filter: Record<string, unknown> = {}
  if (q.before) filter._id = { $lt: new mongoose.Types.ObjectId(q.before) }
  if (q.action) filter.action = new RegExp(`^${escapeRegex(q.action)}`)
  if (q.actorId) filter.actorId = new mongoose.Types.ObjectId(q.actorId)
  // Rows are written in time order, so the id order is the time order and pages never skip or repeat a row.
  const rows = await AuditLog.find(filter).sort({ _id: -1 }).limit(q.limit).lean()
  const actors = await mongoose
    .model('Account')
    .find({ _id: { $in: [...new Set(rows.map((r) => String(r.actorId)))] } }, { email: 1, displayName: 1 })
    .lean<{ _id: mongoose.Types.ObjectId; email: string; displayName?: string | null }[]>()
  const byId = new Map(actors.map((a) => [String(a._id), { email: a.email, name: a.displayName ?? null }]))
  return rows.map((r) => ({
    id: String(r._id),
    actorId: String(r.actorId),
    action: r.action,
    targetType: r.targetType,
    targetId: r.targetId,
    details: (r.details ?? {}) as Record<string, unknown>,
    at: r.at.toISOString(),
    actor: byId.get(String(r.actorId)) ?? null,
  }))
}
