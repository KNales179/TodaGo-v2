// /v1/auth: every route is public; the rate limits guard login and code sending (spec §12).
import { CodeBody, EmailBody, LoginBody, RefreshBody, RegisterBody, ResetBody } from '@todago/contracts'
import { rateLimit } from 'express-rate-limit'
import type { AppDeps } from '../../deps.ts'
import { fail } from '../../lib/errors.ts'
import type { Registry } from '../../lib/rules.ts'
import { isAdmin } from '../accounts/account.model.ts'
import * as auth from './auth.service.ts'

function limiter(deps: AppDeps, windowMs: number, limit: number, key: (req: { ip?: string; body?: { email?: unknown } }) => string) {
  return rateLimit({
    windowMs,
    limit,
    skip: () => !deps.config.rateLimit,
    keyGenerator: key,
    validate: false,
    handler: (_req, res) => {
      res.status(429).json({ error: 'too_many_requests' })
    },
  })
}

const emailOf = (body: { email?: unknown } | undefined) => String(body?.email ?? '').trim().toLowerCase()

export function authRoutes(r: Registry, deps: AppDeps, onAdminLogin: (account: Parameters<typeof auth.issueTokens>[1]) => Promise<unknown>): void {
  const loginLimit = limiter(deps, 15 * 60_000, 10, (req) => `${req.ip}|${emailOf(req.body)}`)
  const codeLimit = limiter(deps, 60 * 60_000, 20, (req) => `${req.ip}`)

  r.add({ method: 'post', path: '/v1/auth/register', rule: 'public', status: 201, body: RegisterBody, before: [codeLimit], handler: ({ body }) => auth.register(deps, body) })

  r.add({
    method: 'post',
    path: '/v1/auth/login',
    rule: 'public',
    body: LoginBody,
    before: [loginLimit],
    handler: async ({ body }) => {
      const account = await auth.checkPassword(deps, body.email, body.password)
      return isAdmin(account.roles) ? onAdminLogin(account) : auth.issueTokens(deps, account)
    },
  })

  r.add({ method: 'post', path: '/v1/auth/refresh', rule: 'public', body: RefreshBody, handler: ({ body }) => auth.refresh(deps, body.refreshToken) })

  r.add({
    method: 'post',
    path: '/v1/auth/logout',
    rule: 'public',
    body: RefreshBody,
    handler: async ({ body }) => {
      await auth.logout(deps, body.refreshToken)
      return { ok: true }
    },
  })

  r.add({ method: 'post', path: '/v1/auth/verify-email', rule: 'public', body: CodeBody, before: [loginLimit], handler: ({ body }) => auth.verifyEmail(deps, body.email, body.code) })
  r.add({ method: 'post', path: '/v1/auth/resend-code', rule: 'public', body: EmailBody, before: [codeLimit], handler: ({ body }) => auth.resendVerify(deps, body.email) })
  r.add({ method: 'post', path: '/v1/auth/forgot-password', rule: 'public', body: EmailBody, before: [codeLimit], handler: ({ body }) => auth.forgotPassword(deps, body.email) })
  r.add({ method: 'post', path: '/v1/auth/verify-reset-code', rule: 'public', body: CodeBody, before: [loginLimit], handler: ({ body }) => auth.verifyResetCode(deps, body.email, body.code) })
  r.add({ method: 'post', path: '/v1/auth/reset-password', rule: 'public', body: ResetBody, handler: ({ body }) => auth.resetPassword(deps, body.resetToken, body.password) })
}

/** Until the two-step login exists (Task 6), admin logins are refused. */
export const adminLoginPending = async (): Promise<never> => fail(501, 'mfa_pending')
