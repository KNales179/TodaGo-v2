// Sign-up, login, refresh rotation with reuse detection, logout and password reset (spec §12).
import type { RegisterBody, Role, TokensOut } from '@todago/contracts'
import type { Types } from 'mongoose'
import { randomUUID } from 'node:crypto'
import type { AppDeps } from '../../deps.ts'
import { ApiError, fail } from '../../lib/errors.ts'
import { hashPassword, verifyPassword } from '../../lib/password.ts'
import { newOpaqueToken, sha256, signAccess, signAppeal } from '../../lib/tokens.ts'
import { Account, assertActive, isAdmin, toAccountOut, type AccountDoc } from '../accounts/account.model.ts'
import { DriverProfile, PassengerProfile } from '../accounts/profiles.model.ts'
import { checkCode, issueResetToken, sendCode, useResetToken } from './codes.service.ts'
import { RefreshToken } from './token.models.ts'
import { showDemoCodes } from '../demo/active.ts'

export const REFRESH_LIFE_MS = 30 * 24 * 3600_000

const isDuplicate = (err: unknown) => (err as { code?: number })?.code === 11000

export async function register(deps: AppDeps, body: RegisterBody) {
  if (await Account.exists({ email: body.email })) fail(409, 'email_taken')
  let account: AccountDoc
  try {
    account = (await Account.create({ email: body.email, passwordHash: await hashPassword(body.password), roles: [body.role] })).toObject()
  } catch (err) {
    if (isDuplicate(err)) fail(409, 'email_taken')
    throw err
  }
  const profile = { accountId: account._id, name: body.name, phone: body.phone }
  if (body.role === 'driver') {
    await DriverProfile.create({ ...profile, licenseNo: body.licenseNo, plate: body.plate, trikeColor: body.trikeColor, capacity: body.capacity })
  } else {
    await PassengerProfile.create(profile)
  }
  // The account exists either way: if the email can't go out (outage, daily cap), say so and let resend retry.
  try {
    const code = await sendCode(deps, account, 'verify_email')
    return { account: toAccountOut(account), codeSent: true, ...((await showDemoCodes(deps)) ? { demoCode: code } : {}) }
  } catch (err) {
    console.error('sign-up code not sent:', err)
    return { account: toAccountOut(account), codeSent: false }
  }
}

/** Fresh tokens; a refresh continues its family, a login starts a new one. */
export async function issueTokens(deps: AppDeps, account: AccountDoc, familyId: string = randomUUID()): Promise<TokensOut> {
  const now = deps.now()
  const refreshToken = newOpaqueToken()
  await RefreshToken.create({ accountId: account._id, hash: sha256(refreshToken), familyId, expiresAt: new Date(now.getTime() + REFRESH_LIFE_MS) })
  return { accessToken: await signAccess(deps.config, String(account._id), account.roles as Role[], now), refreshToken, account: toAccountOut(account) }
}

// A real hash to compare against when the email is unknown, so both answers take the same time.
let dummyHash: Promise<string> | null = null

/** The account whose password matches, or bad_credentials; status is checked after the password. */
export async function checkPassword(deps: AppDeps, email: string, password: string): Promise<AccountDoc> {
  const account = await Account.findOne({ email }).lean<AccountDoc>()
  if (!account) {
    dummyHash ??= hashPassword('not-a-real-password')
    await verifyPassword(password, await dummyHash)
    fail(401, 'bad_credentials')
  }
  if (!(await verifyPassword(password, account.passwordHash))) fail(401, 'bad_credentials')
  try {
    assertActive(account, deps.now())
  } catch (err) {
    // The right password on a restricted account: say why, and (passengers and drivers) hand over an appeal token.
    if (err instanceof ApiError && !isAdmin(account.roles)) {
      err.extra = { ...err.extra, reason: account.statusReason ?? null, appealToken: await signAppeal(deps.config, String(account._id), deps.now()) }
    }
    throw err
  }
  return account
}

export async function refresh(deps: AppDeps, token: string): Promise<TokensOut> {
  const now = deps.now()
  const doc = await RefreshToken.findOne({ hash: sha256(token) })
  if (!doc || doc.revokedAt || doc.expiresAt.getTime() <= now.getTime()) fail(401, 'refresh_invalid')
  // A family is dead once any of its tokens is revoked, including tokens written after the revocation
  // (the winner of a double tap may create its new token after the loser revoked the family).
  if (await RefreshToken.exists({ familyId: doc.familyId, revokedAt: { $ne: null } })) fail(401, 'refresh_invalid')
  if (doc.usedAt) {
    await RefreshToken.updateMany({ familyId: doc.familyId }, { revokedAt: now })
    fail(401, 'refresh_reused')
  }
  // Claim it atomically, so two refreshes racing with the same token can't both win.
  const claimed = await RefreshToken.findOneAndUpdate({ _id: doc._id, usedAt: null }, { usedAt: now })
  if (!claimed) {
    await RefreshToken.updateMany({ familyId: doc.familyId }, { revokedAt: now })
    fail(401, 'refresh_reused')
  }
  const account = await Account.findById(doc.accountId).lean<AccountDoc>()
  if (!account) fail(401, 'refresh_invalid')
  assertActive(account, now)
  return issueTokens(deps, account, doc.familyId)
}

export async function logout(deps: AppDeps, token: string): Promise<void> {
  const doc = await RefreshToken.findOne({ hash: sha256(token) })
  if (doc) await RefreshToken.updateMany({ familyId: doc.familyId }, { revokedAt: deps.now() })
}

export async function revokeAll(deps: AppDeps, accountId: Types.ObjectId | string): Promise<void> {
  await RefreshToken.updateMany({ accountId, revokedAt: null }, { revokedAt: deps.now() })
}

export async function verifyEmail(deps: AppDeps, email: string, code: string) {
  const account = await Account.findOne({ email }).lean<AccountDoc>()
  if (!account) fail(401, 'bad_code')
  await checkCode(deps, account._id, 'verify_email', code)
  const updated = await Account.findByIdAndUpdate(account._id, { emailVerified: true }, { new: true }).lean<AccountDoc>()
  return { account: toAccountOut(updated!) }
}

/** Resends the sign-up code. Unknown and already-verified emails get the same quiet answer. */
export async function resendVerify(deps: AppDeps, email: string) {
  const account = await Account.findOne({ email }).lean<AccountDoc>()
  if (!account || account.emailVerified) return { ok: true }
  const code = await sendCode(deps, account, 'verify_email')
  return { ok: true, ...((await showDemoCodes(deps)) ? { demoCode: code } : {}) }
}

/** Always answers ok, so nobody can learn which emails have accounts. */
export async function forgotPassword(deps: AppDeps, email: string) {
  const account = await Account.findOne({ email }).lean<AccountDoc>()
  // A demo login's password can't be reset (spec §16); the answer looks the same.
  if (!account || account.demo) return { ok: true }
  try {
    const code = await sendCode(deps, account, 'reset_password')
    return { ok: true, ...((await showDemoCodes(deps)) ? { demoCode: code } : {}) }
  } catch {
    return { ok: true }
  }
}

export async function verifyResetCode(deps: AppDeps, email: string, code: string) {
  const account = await Account.findOne({ email }).lean<AccountDoc>()
  if (!account) fail(401, 'bad_code')
  await checkCode(deps, account._id, 'reset_password', code)
  return { resetToken: await issueResetToken(deps, account._id) }
}

export async function resetPassword(deps: AppDeps, resetToken: string, password: string) {
  const accountId = await useResetToken(deps, resetToken)
  await Account.updateOne({ _id: accountId }, { passwordHash: await hashPassword(password) })
  await revokeAll(deps, accountId)
  return { ok: true }
}
