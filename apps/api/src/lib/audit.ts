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

export async function recentAudit(limit: number): Promise<AuditOut[]> {
  const rows = await AuditLog.find().sort({ at: -1, _id: -1 }).limit(limit).lean()
  return rows.map((r) => ({
    id: String(r._id),
    actorId: String(r.actorId),
    action: r.action,
    targetType: r.targetType,
    targetId: r.targetId,
    details: (r.details ?? {}) as Record<string, unknown>,
    at: r.at.toISOString(),
  }))
}
