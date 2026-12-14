// A stored notification: what the bell list shows (spec §13).
import type { NotificationKind, NotificationOut } from '@todago/contracts'
import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  accountId: { type: mongoose.Schema.Types.ObjectId, required: true },
  kind: { type: String, required: true },
  title: { type: String, required: true },
  body: { type: String, required: true },
  data: { type: mongoose.Schema.Types.Mixed, default: {} },
  readAt: { type: Date, default: null },
  at: { type: Date, required: true },
})
schema.index({ accountId: 1, at: -1 })
export const Notification = mongoose.model('Notification', schema)

export interface NotificationDoc {
  _id: mongoose.Types.ObjectId
  accountId: mongoose.Types.ObjectId
  kind: NotificationKind
  title: string
  body: string
  data: Record<string, unknown>
  readAt: Date | null
  at: Date
}

export const toNotificationOut = (n: NotificationDoc): NotificationOut => ({
  id: String(n._id),
  kind: n.kind,
  title: n.title,
  body: n.body,
  data: n.data ?? {},
  readAt: n.readAt ? n.readAt.toISOString() : null,
  at: n.at.toISOString(),
})
