// Email codes: send with a 60 s cooldown, check with 5 tries and a 10-minute life (spec §12, kept values).
import { hashEmailCode, newEmailCode, type CodePurpose } from '../../lib/codes.ts'
import { fail } from '../../lib/errors.ts'
import { newOpaqueToken, sha256 } from '../../lib/tokens.ts'
import type { Types } from 'mongoose'
import type { AppDeps } from '../../deps.ts'
import { OneTimeCode } from './token.models.ts'

export const CODE_LIFE_MS = 10 * 60_000
export const RESEND_COOLDOWN_MS = 60_000
export const MAX_TRIES = 5
export const RESET_TOKEN_LIFE_MS = 15 * 60_000

const SUBJECT: Record<CodePurpose, string> = {
  verify_email: 'Your TODA-GO sign-up code',
  reset_password: 'Your TODA-GO password reset code',
  change_payout: 'Your TODA-GO GCash change code',
}
const BODY: Record<CodePurpose, (code: string, detail?: string) => string> = {
  verify_email: (c) => `Your TODA-GO code is ${c}. It expires in 10 minutes.`,
  reset_password: (c) => `Your TODA-GO password reset code is ${c}. It expires in 10 minutes. If you didn't ask for it, ignore this email.`,
  change_payout: (c, d) =>
    `Your TODA-GO code to change your GCash number to one ending in ${d ?? '????'} is ${c}. It expires in 10 minutes. If you didn't ask for it, change your password now.`,
}

/** Sends a new code (replacing any old one) and returns it, so demo mode can show it on screen. */
/** `bind` ties the code to a value (the new GCash number): checkCode must be given the same value. `detail` goes in the email. */
export async function sendCode(
  deps: AppDeps,
  account: { _id: Types.ObjectId; email: string },
  purpose: CodePurpose,
  opts: { bind?: string; detail?: string } = {},
): Promise<string> {
  const now = deps.now()
  const existing = await OneTimeCode.findOne({ accountId: account._id, purpose })
  if (existing && now.getTime() - existing.sentAt.getTime() < RESEND_COOLDOWN_MS) fail(429, 'resend_too_soon')
  const code = newEmailCode()
  await OneTimeCode.findOneAndUpdate(
    { accountId: account._id, purpose },
    { hash: hashEmailCode(deps.config, purpose, bound(String(account._id), opts.bind), code), tries: 0, sentAt: now, expiresAt: new Date(now.getTime() + CODE_LIFE_MS) },
    { upsert: true },
  )
  try {
    await deps.mailer.send(account.email, SUBJECT[purpose], BODY[purpose](code, opts.detail))
  } catch (err) {
    // An unsent code must not start the resend cooldown.
    await OneTimeCode.deleteOne({ accountId: account._id, purpose })
    throw err
  }
  return code
}

/**
 * Accepts the code once (it is deleted), or fails with bad_code, code_expired or too_many_tries.
 * Each try is claimed atomically before the code is compared, so parallel guesses can't exceed MAX_TRIES.
 * An exhausted code stays (answering too_many_tries) until a new code replaces it or it expires.
 */
const bound = (accountId: string, bind?: string) => (bind ? `${accountId}:${bind}` : accountId)

export async function checkCode(deps: AppDeps, accountId: Types.ObjectId, purpose: CodePurpose, code: string, bind?: string): Promise<void> {
  const doc = await OneTimeCode.findOneAndUpdate({ accountId, purpose, tries: { $lt: MAX_TRIES } }, { $inc: { tries: 1 } }, { new: true })
  if (!doc) fail(401, (await OneTimeCode.exists({ accountId, purpose })) ? 'too_many_tries' : 'bad_code')
  if (doc.expiresAt.getTime() <= deps.now().getTime()) fail(401, 'code_expired')
  if (doc.hash !== hashEmailCode(deps.config, purpose, bound(String(accountId), bind), code)) fail(401, 'bad_code')
  await OneTimeCode.deleteOne({ _id: doc._id, hash: doc.hash })
}

/** A one-time reset token (15 minutes), stored hashed, given after a correct reset code. */
export async function issueResetToken(deps: AppDeps, accountId: Types.ObjectId): Promise<string> {
  const token = newOpaqueToken()
  const now = deps.now()
  await OneTimeCode.findOneAndUpdate(
    { accountId, purpose: 'reset_token' },
    { hash: sha256(token), tries: 0, sentAt: now, expiresAt: new Date(now.getTime() + RESET_TOKEN_LIFE_MS) },
    { upsert: true },
  )
  return token
}

/** The account the reset token belongs to; the token is used up. */
export async function useResetToken(deps: AppDeps, token: string): Promise<Types.ObjectId> {
  const doc = await OneTimeCode.findOneAndDelete({ purpose: 'reset_token', hash: sha256(token) })
  if (!doc || doc.expiresAt.getTime() <= deps.now().getTime()) fail(401, 'bad_code')
  return doc.accountId
}
