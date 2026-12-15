// Changing the GCash number needs an email code (spec §13), so a stolen session can't redirect a driver's payments.
import type mongoose from 'mongoose'
import type { AppDeps } from '../../deps.ts'
import { fail } from '../../lib/errors.ts'
import { Account } from '../accounts/account.model.ts'
import { DriverProfile } from '../accounts/profiles.model.ts'
import { checkCode, sendCode } from '../auth/codes.service.ts'
import { showDemoCodes } from '../demo/active.ts'

export async function requestPayoutChange(deps: AppDeps, accountId: mongoose.Types.ObjectId, gcashNumber: string) {
  const account = await Account.findById(accountId, { email: 1 }).lean()
  if (!account) fail(404, 'not_found')
  const res = await DriverProfile.updateOne({ accountId }, { 'payout.pendingGcash': gcashNumber })
  if (!res.matchedCount) fail(404, 'not_found')
  const code = await sendCode(deps, account, 'change_payout', { bind: gcashNumber, detail: gcashNumber.slice(-4) })
  return { ok: true, ...((await showDemoCodes(deps)) ? { demoCode: code } : {}) }
}

export async function confirmPayoutChange(deps: AppDeps, accountId: mongoose.Types.ObjectId, code: string): Promise<void> {
  const profile = await DriverProfile.findOne({ accountId }, { payout: 1 }).lean()
  const pending = profile?.payout?.pendingGcash
  if (!pending) fail(409, 'nothing_pending')
  // The code was hashed with the number it was sent for, so it only confirms that number.
  await checkCode(deps, accountId, 'change_payout', code, pending)
  const res = await DriverProfile.updateOne({ accountId, 'payout.pendingGcash': pending }, { 'payout.gcashNumber': pending, 'payout.pendingGcash': null })
  if (!res.modifiedCount) fail(409, 'conflict')
}
