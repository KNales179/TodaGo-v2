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
