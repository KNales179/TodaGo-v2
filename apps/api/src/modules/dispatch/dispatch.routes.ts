// Offers for drivers: list, accept, skip (spec §13).
import type { AppDeps } from '../../deps.ts'
import { fail } from '../../lib/errors.ts'
import type { Registry } from '../../lib/rules.ts'
import { objectId } from '../accounts/me.service.ts'
import { Booking, type BookingDoc } from '../bookings/booking.model.ts'
import { bookingOut } from '../bookings/booking-out.ts'
import { ensureDriverState } from '../drivers/drivers.service.ts'
import { acceptRide } from './accept.ts'
import { offerOut } from './dispatch.service.ts'

export function dispatchRoutes(r: Registry, deps: AppDeps): void {
  const driver = ['driver' as const]

  r.add({
    method: 'get',
    path: '/v1/driver/offers',
    rule: driver,
    handler: async ({ account }) => {
      const me = objectId(account!.id)
      const [state, rides] = await Promise.all([
        ensureDriverState(account!.id),
        Booking.find({ status: 'requested', offeredTo: me, skippedBy: { $ne: me } }).sort({ requestedAt: 1 }).lean<BookingDoc[]>(),
      ])
      return { items: rides.map((b) => offerOut(b, state.capacityTotal)) }
    },
  })

  r.add({
    method: 'post',
    path: '/v1/bookings/:id/accept',
    rule: driver,
    handler: async ({ account, params }) => ({ booking: await bookingOut(await acceptRide(deps, params.id!, account!.id), 'driver') }),
  })

  r.add({
    method: 'post',
    path: '/v1/bookings/:id/skip',
    rule: driver,
    handler: async ({ account, params }) => {
      const me = objectId(account!.id)
      const res = await Booking.updateOne({ _id: objectId(params.id!), offeredTo: me }, { $addToSet: { skippedBy: me } })
      if (!res.matchedCount) fail(404, 'not_found')
      return { ok: true }
    },
  })
}
