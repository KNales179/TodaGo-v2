// Who is calling, and may they call this route? (spec §12). The account is loaded on every request, so bans,
// suspensions and role changes apply at once, whatever the access token says.
import type { Role } from '@todago/contracts'
import type { Request } from 'express'
import type { AppDeps } from '../deps.ts'
import { Account, assertActive, type AccountDoc } from '../modules/accounts/account.model.ts'
import { fail } from './errors.ts'
import type { CallerAccount, Rule } from './rules.ts'
import { verifyAccess } from './tokens.ts'

/** The roles a caller effectively holds: a super admin is also an admin; a president is also a driver. */
export function effectiveRoles(roles: readonly string[]): Set<Role> {
  const out = new Set(roles as Role[])
  if (out.has('superAdmin')) out.add('admin')
  if (out.has('president')) out.add('driver')
  return out
}

export const admits = (rule: Rule, roles: readonly string[]) => rule === 'public' || rule.some((r) => effectiveRoles(roles).has(r))

const BOOKING_ROLES: Role[] = ['passenger', 'driver', 'president']

/** Loads the caller from a bearer token; null when there is no usable token. */
export async function identify(req: Request, deps: AppDeps): Promise<AccountDoc | null> {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer ')) return null
  const claims = await verifyAccess(deps.config, header.slice(7), deps.now())
  if (!claims) return null
  return Account.findById(claims.sub).lean<AccountDoc>()
}

export async function checkRule(req: Request, rule: Rule, deps: AppDeps, opts: { allowUnverified?: boolean } = {}): Promise<CallerAccount | null> {
  if (rule === 'public') return null
  const account = await identify(req, deps)
  if (!account) return fail(401, 'unauthenticated')
  assertActive(account, deps.now())
  if (!admits(rule, account.roles)) return fail(403, 'forbidden')
  // An unverified email may still use its account pages, but not the booking side of the app.
  const viaAdmin = rule.some((r) => (r === 'admin' || r === 'superAdmin') && effectiveRoles(account.roles).has(r))
  if (!account.emailVerified && !opts.allowUnverified && !viaAdmin && rule.some((r) => BOOKING_ROLES.includes(r))) fail(403, 'email_unverified')
  return { id: String(account._id), roles: account.roles as Role[], email: account.email }
}
