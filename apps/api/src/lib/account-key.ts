// Rate-limit keys per account: limits run before the rule check, so the key reads the verified access token
// itself and falls back to the client IP for a missing or bad token.
import type { AppDeps } from '../deps.ts'
import { limiter, clientKey } from '../modules/auth/auth.routes.ts'
import { verifyAccess } from './tokens.ts'

export function accountLimiter(deps: AppDeps, windowMs: number, limit: number, name: string) {
  return limiter(deps, windowMs, limit, async (req) => {
    const raw = req.headers?.authorization
    const header = typeof raw === 'string' ? raw : ''
    const token = header.startsWith('Bearer ') ? header.slice(7) : ''
    const claims = token ? await verifyAccess(deps.config, token, deps.now()).catch(() => null) : null
    return `${name}:${claims ? `acct:${claims.sub}` : `ip:${clientKey(req.ip)}`}`
  })
}
