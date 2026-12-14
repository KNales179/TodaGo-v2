// /v1/bookings: book, read and cancel rides (spec §13). Progress, accept and payment routes live with their modules.
import { BookBody, CancelBody, ProgressBody } from '@todago/contracts'
import { z } from 'zod'
import type { AppDeps } from '../../deps.ts'
import { accountLimiter } from '../../lib/account-key.ts'
import type { Registry } from '../../lib/rules.ts'
import { bookingOut } from './booking-out.ts'
import { activeRides, createBooking, history, viewerOf } from './bookings.service.ts'
import './stops.ts'
import { loadOwned, transition } from './transition.ts'

const HistoryQuery = z.object({ before: z.string().optional() })

export function bookingRoutes(r: Registry, deps: AppDeps): void {
  const riders = ['passenger' as const, 'driver' as const]

  r.add({
    method: 'post',
    path: '/v1/bookings',
    rule: ['passenger'],
    status: 201,
    body: BookBody,
    before: [accountLimiter(deps, 10 * 60_000, 10, 'book')],
    handler: async ({ account, body }) => ({ booking: await bookingOut(await createBooking(deps, account!.id, body), 'passenger') }),
  })

  r.add({
    method: 'get',
    path: '/v1/bookings/active',
    rule: riders,
    handler: async ({ account }) => {
      const viewer = viewerOf(account!.roles)
      return { items: await Promise.all((await activeRides(viewer, account!.id)).map((b) => bookingOut(b, viewer))) }
    },
  })

  r.add({
    method: 'get',
    path: '/v1/bookings/history',
    rule: riders,
    handler: async ({ account, req }) => {
      const viewer = viewerOf(account!.roles)
      const page = await history(viewer, account!.id, HistoryQuery.parse(req.query).before)
      return { items: await Promise.all(page.items.map((b) => bookingOut(b, viewer))), next: page.next }
    },
  })

  r.add({
    method: 'get',
    path: '/v1/bookings/:id',
    rule: [...riders, 'admin'],
    handler: async ({ account, params }) => {
      const viewer = viewerOf(account!.roles)
      return { booking: await bookingOut(await loadOwned(params.id!, { kind: viewer, id: account!.id }), viewer) }
    },
  })

  r.add({
    method: 'post',
    path: '/v1/bookings/:id/cancel',
    rule: riders,
    body: CancelBody,
    handler: async ({ account, params, body }) => {
      const viewer = viewerOf(account!.roles)
      return { booking: await bookingOut(await transition(deps, params.id!, 'cancel', { kind: viewer, id: account!.id }, body.reason), viewer) }
    },
  })

  // The driver's steps (core decides who may send which; a passenger gets wrong_actor).
  r.add({
    method: 'post',
    path: '/v1/bookings/:id/progress',
    rule: riders,
    body: ProgressBody,
    handler: async ({ account, params, body }) => {
      const viewer = viewerOf(account!.roles)
      return { booking: await bookingOut(await transition(deps, params.id!, body.event, { kind: viewer, id: account!.id }), viewer) }
    },
  })
}
