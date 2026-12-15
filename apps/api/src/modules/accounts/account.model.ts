// One account per person: login and status (spec §9, §12). Role details live in the profiles.
import type { AccountOut, Role } from '@todago/contracts'
import mongoose, { type InferSchemaType } from 'mongoose'
import { fail } from '../../lib/errors.ts'

const schema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    roles: { type: [String], required: true },
    status: { type: String, enum: ['active', 'suspended', 'banned'], default: 'active' },
    suspendedUntil: { type: Date, default: null },
    /** Why the account was banned or suspended; shown on the restricted screen and copied into an appeal. */
    statusReason: { type: String, default: null },
    emailVerified: { type: Boolean, default: false },
    /** Base32 authenticator secret, admins only, set once two-step setup is confirmed. */
    totpSecret: { type: String, default: null },
    /** Shown in the admin site and audit log; admins only (passengers and drivers have profiles). */
    displayName: { type: String, default: null },
    /** Expo push tokens of the account's phones, newest last, at most 5. */
    pushTokens: { type: [String], default: [] },
    /** Uploaded document references (Cloudinary public ids), the latest per purpose. */
    documents: { type: [new mongoose.Schema({ purpose: String, publicId: String, at: Date }, { _id: false })], default: [] },
    /** Demo seed only (spec §16): which demo login this is (passenger, driver, president, admin), so it is protected. */
    demo: { type: String, default: null },
    /** Demo seed only: a bot driver that takes rides nobody accepted; `parked` sample drivers stay online at their terminal. */
    bot: { type: Boolean, default: false },
    parked: { type: Boolean, default: false },
  },
  { timestamps: true },
)

export type AccountDoc = InferSchemaType<typeof schema> & { _id: mongoose.Types.ObjectId }
export const Account = mongoose.model('Account', schema)

export const toAccountOut = (a: AccountDoc): AccountOut => ({
  id: String(a._id),
  email: a.email,
  roles: a.roles as Role[],
  status: a.status as AccountOut['status'],
  suspendedUntil: a.suspendedUntil ? a.suspendedUntil.toISOString() : null,
  emailVerified: a.emailVerified,
})

/** Bans and running suspensions stop the account everywhere; a suspension that has ended counts as active. */
export function assertActive(a: Pick<AccountDoc, 'status' | 'suspendedUntil'>, now: Date): void {
  if (a.status === 'banned') fail(403, 'account_banned')
  if (a.status === 'suspended' && (!a.suspendedUntil || a.suspendedUntil.getTime() > now.getTime()))
    fail(403, 'account_suspended', a.suspendedUntil ? { until: a.suspendedUntil.toISOString() } : undefined)
}

export const isAdmin = (roles: readonly string[]) => roles.includes('admin') || roles.includes('superAdmin')
