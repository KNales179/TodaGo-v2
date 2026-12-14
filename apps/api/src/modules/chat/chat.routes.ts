// /v1/bookings/:id/messages (spec §13): only the ride's passenger and driver write; admins may read.
// Open from accept until 1 hour after the ride ends.
import { MessageBody } from '@todago/contracts'
import { FINAL_STATUSES } from '@todago/core'
import { z } from 'zod'
import type { AppDeps } from '../../deps.ts'
import { accountLimiter } from '../../lib/account-key.ts'
import { fail } from '../../lib/errors.ts'
import type { Registry } from '../../lib/rules.ts'
import { objectId } from '../accounts/me.service.ts'
import type { BookingDoc } from '../bookings/booking.model.ts'
import { viewerOf } from '../bookings/bookings.service.ts'
import { loadOwned } from '../bookings/transition.ts'
import { Message, toMessageOut, type MessageDoc } from './message.model.ts'

export const CHAT_GRACE_MS = 3_600_000
const PAGE = 50
const PageQuery = z.object({ before: z.string().optional() })

function chatOpen(b: BookingDoc, now: Date): boolean {
  if (!b.passengerId || !b.driverId || b.status === 'requested') return false
  if (!FINAL_STATUSES.includes(b.status)) return true
  return !!b.finishedAt && now.getTime() - b.finishedAt.getTime() < CHAT_GRACE_MS
}

export function chatRoutes(r: Registry, deps: AppDeps): void {
  r.add({
    method: 'get',
    path: '/v1/bookings/:id/messages',
    rule: ['passenger', 'driver', 'admin'],
    handler: async ({ account, params, req }) => {
      const b = await loadOwned(params.id!, { kind: viewerOf(account!.roles), id: account!.id })
      const { before } = PageQuery.parse(req.query)
      const rows = await Message.find({ bookingId: b._id, ...(before ? { _id: { $lt: objectId(before) } } : {}) })
        .sort({ _id: -1 })
        .limit(PAGE + 1)
        .lean<MessageDoc[]>()
      const items = rows.slice(0, PAGE)
      return { items: items.map(toMessageOut), next: rows.length > PAGE ? String(items.at(-1)!._id) : null }
    },
  })

  r.add({
    method: 'post',
    path: '/v1/bookings/:id/messages',
    rule: ['passenger', 'driver'],
    status: 201,
    body: MessageBody,
    before: [accountLimiter(deps, 60_000, 30, 'chat')],
    handler: async ({ account, params, body }) => {
      const kind = viewerOf(account!.roles) as 'passenger' | 'driver'
      const b = await loadOwned(params.id!, { kind, id: account!.id })
      const now = deps.now()
      if (!chatOpen(b, now)) fail(409, 'chat_closed')
      const doc = (await Message.create({ bookingId: b._id, senderId: account!.id, senderKind: kind, text: body.text, at: now })).toObject() as unknown as MessageDoc
      const message = toMessageOut(doc)
      const other = kind === 'passenger' ? b.driverId : b.passengerId
      deps.realtime?.emitToAccount(String(other), 'chat:message', message)
      return { message }
    },
  })
}
