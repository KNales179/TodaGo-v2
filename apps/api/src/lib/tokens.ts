// Access tokens (15 min), two-step login tokens (5 min) and opaque refresh/reset tokens (spec §12).
import type { Role } from '@todago/contracts'
import { jwtVerify, SignJWT } from 'jose'
import { createHash, randomBytes } from 'node:crypto'
import type { Config } from '../config.ts'

const ACCESS_S = 15 * 60
const MFA_S = 5 * 60
const APPEAL_S = 30 * 60
type Keyed = Pick<Config, 'jwtSecret'>
const key = (cfg: Keyed) => new TextEncoder().encode(cfg.jwtSecret)
const secs = (d: Date) => Math.floor(d.getTime() / 1000)

async function sign(cfg: Keyed, claims: Record<string, unknown>, sub: string, now: Date, ttlS: number) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuedAt(secs(now))
    .setExpirationTime(secs(now) + ttlS)
    .sign(key(cfg))
}

async function verify(cfg: Keyed, token: string, now: Date) {
  try {
    const { payload } = await jwtVerify(token, key(cfg), { algorithms: ['HS256'], currentDate: now })
    return payload
  } catch {
    return null
  }
}

export const signAccess = (cfg: Keyed, accountId: string, roles: Role[], now: Date) => sign(cfg, { purpose: 'access', roles }, accountId, now, ACCESS_S)

export async function verifyAccess(cfg: Keyed, token: string, now: Date): Promise<{ sub: string; roles: Role[] } | null> {
  const p = await verify(cfg, token, now)
  if (!p || p.purpose !== 'access' || typeof p.sub !== 'string' || !Array.isArray(p.roles)) return null
  return { sub: p.sub, roles: p.roles as Role[] }
}

/** A two-step login token. During setup it carries the not-yet-saved authenticator secret. */
export const signMfa = (cfg: Keyed, accountId: string, now: Date, secret?: string) =>
  sign(cfg, secret ? { purpose: 'mfa', secret } : { purpose: 'mfa' }, accountId, now, MFA_S)

export async function verifyMfa(cfg: Keyed, token: string, now: Date): Promise<{ sub: string; secret?: string } | null> {
  const p = await verify(cfg, token, now)
  if (!p || p.purpose !== 'mfa' || typeof p.sub !== 'string') return null
  return typeof p.secret === 'string' ? { sub: p.sub, secret: p.secret } : { sub: p.sub }
}

/** Lets a banned or suspended account file and read its appeal, and nothing else (spec §13). */
export const signAppeal = (cfg: Keyed, accountId: string, now: Date) => sign(cfg, { purpose: 'appeal' }, accountId, now, APPEAL_S)

export async function verifyAppeal(cfg: Keyed, token: string, now: Date): Promise<string | null> {
  const p = await verify(cfg, token, now)
  return p && p.purpose === 'appeal' && typeof p.sub === 'string' ? p.sub : null
}

export const newOpaqueToken = () => randomBytes(32).toString('base64url')
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')
