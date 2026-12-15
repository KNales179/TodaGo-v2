// Sign-in decisions for the staff site (spec §15).
import type { Role } from '@todago/contracts'
import type { LoginOut } from './api/client.ts'

/** What a correct password led to: the second step, or an account that isn't staff (tokens straight away). */
export function loginStep(out: LoginOut): 'verify' | 'setup' | 'not_staff' {
  if ('mfa' in out) return out.mfa
  return 'not_staff'
}

export const isStaff = (roles: readonly string[]): boolean => roles.includes('admin') || roles.includes('superAdmin')
export const isSuper = (roles: readonly string[]): boolean => roles.includes('superAdmin')

/** "JBSWY3DP…" as "JBSW Y3DP …", easier to type into an authenticator app. */
export const groupSecret = (s: string): string => s.replace(/\s+/g, '').match(/.{1,4}/g)?.join(' ') ?? ''

export type { Role }
