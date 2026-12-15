// Admin accounts: the first super admin comes from a script; only a super admin creates admins (spec §12).
import type { Role } from '@todago/contracts'
import { fail } from '../../lib/errors.ts'
import { hashPassword } from '../../lib/password.ts'
import { Account, toAccountOut, type AccountDoc } from './account.model.ts'

export async function createAdminAccount(email: string, password: string, role: Extract<Role, 'admin' | 'superAdmin'>, displayName: string | null = null) {
  const clean = email.trim().toLowerCase()
  if (await Account.exists({ email: clean })) fail(409, 'email_taken')
  try {
    const doc = await Account.create({ email: clean, passwordHash: await hashPassword(password), roles: [role], emailVerified: true, displayName })
    return toAccountOut(doc.toObject() as AccountDoc)
  } catch (err) {
    if ((err as { code?: number }).code === 11000) fail(409, 'email_taken')
    throw err
  }
}

export const createSuperAdmin = (email: string, password: string) => createAdminAccount(email, password, 'superAdmin')

/**
 * Runs `apply` (which bans or suspends `target`) without ever leaving the site with no active super admin.
 * Before: refused when no other super admin is active. After: if two restrictions landed together and none is
 * left active, this call puts `target` back as it was and answers `last_super_admin` (no transactions needed).
 */
export async function withSuperAdminGuard<T>(target: AccountDoc, nextStatus: AccountDoc['status'], apply: () => Promise<T>): Promise<T> {
  const guarded = target.roles.includes('superAdmin') && nextStatus !== 'active'
  if (guarded && (await Account.countDocuments({ roles: 'superAdmin', status: 'active', _id: { $ne: target._id } })) < 1) fail(409, 'last_super_admin')
  const out = await apply()
  if (guarded && (await Account.countDocuments({ roles: 'superAdmin', status: 'active' })) < 1) {
    await Account.updateOne(
      { _id: target._id, status: nextStatus },
      { status: target.status, statusReason: target.statusReason ?? null, suspendedUntil: target.suspendedUntil ?? null },
    )
    fail(409, 'last_super_admin')
  }
  return out
}
