// Payments (spec §13): the passenger's "I've paid" for GCash, the driver's earnings, and the GCash number change.
import { CodeOnlyBody, PayoutBody } from '@todago/contracts'
import { lucenaDay } from '@todago/core'
import { z } from 'zod'
import type { AppDeps } from '../../deps.ts'
import { fail } from '../../lib/errors.ts'
import type { Registry } from '../../lib/rules.ts'
import { loadMe, objectId } from '../accounts/me.service.ts'
import { Booking, type BookingDoc } from '../bookings/booking.model.ts'
import { announce, loadOwned } from '../bookings/transition.ts'
import { bookingOut } from '../bookings/booking-out.ts'
import { notify } from '../notifications/notify.ts'
import { earnings, lucenaMidnight, MAX_EARNINGS_DAYS } from './earnings.ts'
import { confirmPayoutChange, requestPayoutChange } from './payout.service.ts'

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD')
const EarningsQuery = z
  .object({ from: Day.optional(), to: Day.optional() })
  .transform((q, ctx) => {
    const to = q.to ?? q.from
    const out = { from: q.from ?? to, to }
    if (!out.from || !out.to) return out
    const span = (lucenaMidnight(out.to).getTime() - lucenaMidnight(out.from).getTime()) / 86_400_000
    if (!(span >= 0 && span < MAX_EARNINGS_DAYS)) ctx.addIssue({ code: 'custom', path: ['to'], message: `from ≤ to, at most ${MAX_EARNINGS_DAYS} days` })
    return out
  })

export function paymentRoutes(r: Registry, deps: AppDeps): void {
  r.add({
    method: 'post',
    path: '/v1/bookings/:id/paid',
    rule: ['passenger'],
    handler: async ({ account, params }) => {
      const b = await loadOwned(params.id!, { kind: 'passenger', id: account!.id })
      if (b.payment.method !== 'gcash') fail(409, 'not_gcash')
      if (b.status !== 'on_trip' && b.status !== 'awaiting_payment') fail(409, 'not_allowed')
      // Only the first tap counts; the driver is told once.
      const claimed = await Booking.findOneAndUpdate({ _id: b._id, 'payment.claimedAt': null }, { 'payment.claimedAt': deps.now() }, { new: true }).lean<BookingDoc>()
      const now = claimed ?? (await Booking.findById(b._id).lean<BookingDoc>())!
      if (claimed) {
        await announce(deps, claimed)
        if (claimed.driverId) await notify(deps, String(claimed.driverId), 'payment_claimed', { bookingId: String(b._id) })
      }
      return { booking: await bookingOut(now, 'passenger') }
    },
  })

  r.add({
    method: 'get',
    path: '/v1/driver/earnings',
    rule: ['driver'],
    handler: async ({ account, req }) => {
      const q = EarningsQuery.parse(req.query)
      const today = lucenaDay(deps.now())
      return earnings(account!.id, q.from ?? today, q.to ?? today)
    },
  })

  r.add({
    method: 'post',
    path: '/v1/me/payout',
    rule: ['driver'],
    body: PayoutBody,
    handler: ({ account, body }) => requestPayoutChange(deps, objectId(account!.id), body.gcashNumber),
  })

  r.add({
    method: 'post',
    path: '/v1/me/payout/confirm',
    rule: ['driver'],
    body: CodeOnlyBody,
    handler: async ({ account, body }) => {
      await confirmPayoutChange(deps, objectId(account!.id), body.code)
      return loadMe(account!.id)
    },
  })
}
