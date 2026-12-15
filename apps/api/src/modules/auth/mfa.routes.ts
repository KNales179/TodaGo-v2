// Admin two-step login with an authenticator app (spec §12; kept: TOTP, window 1; new: every admin).
import { EmailSchema, MfaBody, NameSchema, PasswordSchema, type AdminRowOut, type MfaOut, type Role } from '@todago/contracts'
import { z } from 'zod'
import type { AppDeps } from '../../deps.ts'
import { fail } from '../../lib/errors.ts'
import type { Registry } from '../../lib/rules.ts'
import { signMfa, verifyMfa } from '../../lib/tokens.ts'
import { newTotpSecret, otpauthUrl, verifyTotp } from '../../lib/totp.ts'
import { Account, assertActive, isAdmin, type AccountDoc } from '../accounts/account.model.ts'
import { createAdminAccount } from '../accounts/admins.service.ts'
import { audit } from '../../lib/audit.ts'
import { clientKey, limiter } from './auth.routes.ts'
import { issueTokens, revokeAll } from './auth.service.ts'
import { objectId } from '../accounts/me.service.ts'

/** The answer to a correct admin password: never tokens yet, only the second step. */
export function adminLogin(deps: AppDeps) {
  return async (account: AccountDoc): Promise<MfaOut> => {
    const now = deps.now()
    if (account.totpSecret) return { mfa: 'verify', mfaToken: await signMfa(deps.config, String(account._id), now) }
    // First sign-in: the secret travels inside the short-lived token and is saved only after a valid code.
    const secret = newTotpSecret()
    return { mfa: 'setup', mfaToken: await signMfa(deps.config, String(account._id), now, secret), secret, otpauthUrl: otpauthUrl(secret, account.email) }
  }
}

export const REMOVED_REASON = 'Removed by a super admin'

const NewAdminBody = z.object({ email: EmailSchema, password: PasswordSchema, name: NameSchema })

export function mfaRoutes(r: Registry, deps: AppDeps): void {
  // Six digits are guessable without a limit: 10 tries per 15 minutes per IP, like login.
  const mfaLimit = limiter(deps, 15 * 60_000, 10, (req) => `${clientKey(req.ip)}|mfa`)
  r.add({
    method: 'post',
    path: '/v1/auth/mfa',
    rule: 'public',
    body: MfaBody,
    before: [mfaLimit],
    handler: async ({ body }) => {
      const now = deps.now()
      const claims = await verifyMfa(deps.config, body.mfaToken, now)
      if (!claims) fail(401, 'mfa_invalid')
      const account = await Account.findById(claims.sub).lean<AccountDoc>()
      if (!account || !isAdmin(account.roles)) fail(401, 'mfa_invalid')
      assertActive(account, now)
      // A setup token is only good while the account has no secret; a verify token needs the saved one.
      const secret = claims.secret ? (account.totpSecret ? null : claims.secret) : account.totpSecret
      if (!secret || !verifyTotp(secret, body.code, now)) fail(401, 'mfa_invalid')
      if (claims.secret) await Account.updateOne({ _id: account._id, totpSecret: null }, { totpSecret: secret })
      return issueTokens(deps, { ...account, totpSecret: secret })
    },
  })

  r.add({
    method: 'post',
    path: '/v1/admin/admins',
    rule: ['superAdmin'],
    status: 201,
    body: NewAdminBody,
    handler: async ({ account, body }) => {
      const made = await createAdminAccount(body.email, body.password, 'admin', body.name)
      await audit(deps.now(), account!.id, 'admin.created', 'account', made.id, { email: made.email })
      return { account: made }
    },
  })

  r.add({
    method: 'get',
    path: '/v1/admin/admins',
    rule: ['superAdmin'],
    handler: async () => {
      const rows = await Account.find({ roles: { $in: ['admin', 'superAdmin'] } }).sort({ _id: 1 }).lean<AccountDoc[]>()
      const items: AdminRowOut[] = rows.map((a) => ({
        id: String(a._id),
        email: a.email,
        name: a.displayName ?? null,
        roles: a.roles as Role[],
        status: a.status as AdminRowOut['status'],
        createdAt: (a as unknown as { createdAt: Date }).createdAt.toISOString(),
      }))
      return { items }
    },
  })

  r.add({
    method: 'delete',
    path: '/v1/admin/admins/:id',
    rule: ['superAdmin'],
    handler: async ({ account, params }) => {
      const id = objectId(params.id)
      if (String(id) === account!.id) fail(409, 'cannot_remove_self')
      const target = await Account.findById(id).lean<AccountDoc>()
      if (!target || !isAdmin(target.roles)) fail(404, 'not_found')
      const isSuper = target.roles.includes('superAdmin')
      const othersActive = () => Account.countDocuments({ roles: 'superAdmin', status: 'active', _id: { $ne: id } })
      if (isSuper && (await othersActive()) < 1) fail(409, 'last_super_admin')
      const res = await Account.updateOne({ _id: id, status: { $ne: 'banned' } }, { status: 'banned', statusReason: REMOVED_REASON, suspendedUntil: null })
      if (!res.modifiedCount) fail(409, 'conflict')
      // Two super admins removing each other at once both pass the check above; whoever finds no active super
      // admin left afterwards undoes their own removal, so the site is never left without one.
      if (isSuper && (await Account.countDocuments({ roles: 'superAdmin', status: 'active' })) < 1) {
        await Account.updateOne(
          { _id: id, status: 'banned', statusReason: REMOVED_REASON },
          { status: target.status, statusReason: target.statusReason ?? null, suspendedUntil: target.suspendedUntil ?? null },
        )
        fail(409, 'last_super_admin')
      }
      await revokeAll(deps, id)
      deps.realtime?.disconnectAccount(String(id))
      await audit(deps.now(), account!.id, 'admin.removed', 'account', String(id), { email: target.email })
      return { ok: true }
    },
  })
}
