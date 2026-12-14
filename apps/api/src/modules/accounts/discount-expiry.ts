// Nightly discount expiry (spec §13): once per Lucena day, approved discounts past validUntil go back to none.
import { LUCENA_UTC_OFFSET_MIN } from '@todago/core'
import type { AppDeps } from '../../deps.ts'
import { claimAbove } from '../../lib/meta.ts'
import { sweepSteps } from '../../lib/sweep.ts'
import { notify } from '../notifications/notify.ts'
import { PassengerProfile } from './profiles.model.ts'

const lucenaDayNumber = (at: Date) => Math.floor((at.getTime() + LUCENA_UTC_OFFSET_MIN * 60_000) / 86_400_000)

export async function expireDiscounts(deps: AppDeps): Promise<number> {
  const now = deps.now()
  if (!(await claimAbove('job:discount-expiry', lucenaDayNumber(now)))) return 0
  const due = await PassengerProfile.find({ 'discount.status': 'approved', 'discount.validUntil': { $lte: now } }, { accountId: 1 }).lean()
  let n = 0
  for (const p of due) {
    const res = await PassengerProfile.updateOne({ _id: p._id, 'discount.status': 'approved' }, { 'discount.status': 'none' })
    if (!res.modifiedCount) continue
    n += 1
    await notify(deps, String(p.accountId), 'discount_expired', {})
  }
  return n
}

sweepSteps.push({ name: 'discountExpiry', run: expireDiscounts })
