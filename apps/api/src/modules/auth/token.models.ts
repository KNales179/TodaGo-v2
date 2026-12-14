// Refresh tokens and one-time codes, stored only as hashes. TTL indexes remove expired ones (spec §12).
import mongoose from 'mongoose'

const refreshSchema = new mongoose.Schema({
  accountId: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true, index: true },
  hash: { type: String, required: true, unique: true },
  familyId: { type: String, required: true, index: true },
  usedAt: { type: Date, default: null },
  revokedAt: { type: Date, default: null },
  expiresAt: { type: Date, required: true },
})
refreshSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })
export const RefreshToken = mongoose.model('RefreshToken', refreshSchema)

/** An email code (verify_email, reset_password) or a reset token (reset_token): one per account and purpose. */
const codeSchema = new mongoose.Schema({
  accountId: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true },
  purpose: { type: String, enum: ['verify_email', 'reset_password', 'change_payout', 'reset_token'], required: true },
  hash: { type: String, required: true },
  tries: { type: Number, default: 0 },
  sentAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
})
codeSchema.index({ accountId: 1, purpose: 1 }, { unique: true })
codeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })
export const OneTimeCode = mongoose.model('OneTimeCode', codeSchema)
