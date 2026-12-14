// /v1/admin/bookings: list rides, replay a ride's events, cancel a ride (audited) (spec §13).
import { CancelBody, type BookingEventOut } from '@todago/contracts'
import { z } from 'zod'
import type { AppDeps } from '../../deps.ts'
import { audit } from '../../lib/audit.ts'
import type { Registry } from '../../lib/rules.ts'
import { objectId } from '../accounts/me.service.ts'
import { Booking, BookingEvent, type BookingDoc } from './booking.model.ts'
import { bookingOut } from './booking-out.ts'
import { loadOwned, transition } from './transition.ts'

const ListQuery = z.object({
  status: z.enum(['requested', 'assigned', 'arrived', 'on_trip', 'awaiting_payment', 'completed', 'expired', 'cancelled']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
})

interface EventRow {
  from: string | null
  to: string
  event: string
  actorKind: string
  actorId: unknown
  reason: string | null
  at: Date
}

export function adminBookingRoutes(r: Registry, deps: AppDeps): void {
  const admin = ['admin' as const]

  r.add({
    method: 'get',
    path: '/v1/admin/bookings',
    rule: admin,
    handler: async ({ req }) => {
      const q = ListQuery.parse(req.query)
      const rows = await Booking.find(q.status ? { status: q.status } : {}).sort({ _id: -1 }).limit(q.limit).lean<BookingDoc[]>()
      return { items: await Promise.all(rows.map((b) => bookingOut(b, 'admin'))) }
    },
  })

  r.add({
    method: 'get',
    path: '/v1/admin/bookings/:id/events',
    rule: admin,
    handler: async ({ params }) => {
      const b = await loadOwned(params.id!, { kind: 'admin', id: null })
      const rows = await BookingEvent.find({ bookingId: b._id }).sort({ at: 1, _id: 1 }).lean<EventRow[]>()
      const items: BookingEventOut[] = rows.map((e) => ({
        from: e.from as BookingEventOut['from'],
        to: e.to as BookingEventOut['to'],
        event: e.event as BookingEventOut['event'],
        actorKind: e.actorKind as BookingEventOut['actorKind'],
        actorId: e.actorId ? String(e.actorId) : null,
        reason: e.reason,
        at: e.at.toISOString(),
      }))
      return { items }
    },
  })

  r.add({
    method: 'post',
    path: '/v1/admin/bookings/:id/cancel',
    rule: admin,
    body: CancelBody,
    handler: async ({ account, params, body }) => {
      const b = await transition(deps, String(objectId(params.id!)), 'cancel', { kind: 'admin', id: account!.id }, body.reason)
      await audit(deps.now(), account!.id, 'booking.cancelled', 'booking', String(b._id), { reason: body.reason })
      return { booking: await bookingOut(b, 'admin') }
    },
  })
}
