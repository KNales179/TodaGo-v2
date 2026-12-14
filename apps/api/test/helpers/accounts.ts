import type { Role } from '@todago/contracts'
import type { AppDeps } from '../../src/deps.ts'
import { signAccess } from '../../src/lib/tokens.ts'
import { Account } from '../../src/modules/accounts/account.model.ts'
import { DriverProfile, PassengerProfile } from '../../src/modules/accounts/profiles.model.ts'

export type Caller = 'passenger' | 'driver' | 'president' | 'admin' | 'superAdmin'

let n = 0

/**
 * A ready account of one kind, email verified, with its profile, and an access token signed directly (admins
 * skip the two-step login). A president is a driver flagged as president; give `todaId` to put them in a TODA.
 */
export async function seedAccount(deps: AppDeps, kind: Caller, opts: { todaId?: string | null; emailVerified?: boolean } = {}) {
  n += 1
  const roles: Role[] = kind === 'president' ? ['driver', 'president'] : [kind]
  const email = `${kind}${n}@todago.test`
  const account = await Account.create({ email, passwordHash: 'scrypt$x$y', roles, emailVerified: opts.emailVerified ?? true, displayName: kind.startsWith('admin') || kind === 'superAdmin' ? `Admin ${n}` : null })
  if (kind === 'passenger') await PassengerProfile.create({ accountId: account._id, name: `Passenger ${n}`, phone: '+639170000000' })
  if (kind === 'driver' || kind === 'president')
    await DriverProfile.create({
      accountId: account._id,
      name: `Driver ${n}`,
      phone: '+639180000000',
      licenseNo: `L-${n}`,
      plate: `TRK ${n}`,
      trikeColor: 'yellow',
      capacity: 4,
      todaId: opts.todaId ?? null,
      isPresident: kind === 'president',
    })
  const token = await signAccess(deps.config, String(account._id), roles, deps.now())
  return { id: String(account._id), email, token, auth: { Authorization: `Bearer ${token}` } }
}

/** A new access token for `who` at the deps clock's time (tokens last 15 minutes; tests that move the clock need one). */
export async function freshAuth(deps: AppDeps, who: { id: string }) {
  const acc = await Account.findById(who.id).lean()
  return { Authorization: `Bearer ${await signAccess(deps.config, who.id, acc!.roles as Role[], deps.now())}` }
}
