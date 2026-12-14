// Where an account lands, what a refused login means, and the resend wait (spec §14).
import type { MeOut } from '@todago/contracts'
import { ApiFailure } from '../../lib/api/http.ts'

export type Home = '/welcome' | '/verify' | '/passenger' | '/driver'

/** Drivers (presidents included) get the driver side; passengers theirs. Admins use the admin site. */
export function homeFor(me: MeOut | null): Home {
  if (!me) return '/welcome'
  const roles: readonly string[] = me.account.roles
  if (!me.account.emailVerified) return '/verify'
  if (roles.includes('driver')) return '/driver'
  if (roles.includes('passenger')) return '/passenger'
  return '/welcome'
}

export interface Restriction {
  kind: 'banned' | 'suspended'
  reason: string | null
  until: string | null
  appealToken: string
}

export function restrictionFrom(err: unknown): Restriction | null {
  if (!(err instanceof ApiFailure) || (err.code !== 'account_banned' && err.code !== 'account_suspended')) return null
  const token = err.extra.appealToken
  if (typeof token !== 'string' || !token) return null
  return {
    kind: err.code === 'account_banned' ? 'banned' : 'suspended',
    reason: typeof err.extra.reason === 'string' ? err.extra.reason : null,
    until: typeof err.extra.until === 'string' ? err.extra.until : null,
    appealToken: token,
  }
}

export const RESEND_WAIT_MS = 60_000

/** Whole seconds left before another code may be sent (the server's 60 s cooldown). */
export function cooldownLeft(sentAt: number | null, now: number): number {
  if (sentAt === null) return 0
  return Math.max(0, Math.ceil((sentAt + RESEND_WAIT_MS - now) / 1000))
}

/** One message per field, from the server's validation_failed issues or a Zod error on the phone. */
export function fieldErrors(err: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  const add = (path: string, message: string) => {
    if (path && !(path in out)) out[path] = message
  }
  if (err instanceof ApiFailure) {
    const issues = err.extra.issues
    if (Array.isArray(issues)) for (const i of issues as { path?: unknown; message?: unknown }[]) add(String(i.path ?? ''), String(i.message ?? ''))
    return out
  }
  const zIssues = (err as { issues?: { path: PropertyKey[]; message: string }[] } | null)?.issues
  if (Array.isArray(zIssues)) for (const i of zIssues) add(i.path.map(String).join('.'), i.message)
  return out
}
