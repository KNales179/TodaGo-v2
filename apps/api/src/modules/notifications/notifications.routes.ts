// /v1/notifications (the bell list) and /v1/me/push-tokens (spec §13).
import { PushTokenBody, ReadBody } from '@todago/contracts'
import type { AppDeps } from '../../deps.ts'
import type { Registry } from '../../lib/rules.ts'
import { Account } from '../accounts/account.model.ts'
import { Notification, toNotificationOut, type NotificationDoc } from './notification.model.ts'

const MAX_TOKENS = 5
const anyone = ['passenger' as const, 'driver' as const, 'admin' as const]

export function notificationRoutes(r: Registry, deps: AppDeps): void {
  r.add({
    method: 'get',
    path: '/v1/notifications',
    rule: anyone,
    handler: async ({ account }) => {
      const [items, unread] = await Promise.all([
        Notification.find({ accountId: account!.id }).sort({ at: -1, _id: -1 }).limit(50).lean<NotificationDoc[]>(),
        Notification.countDocuments({ accountId: account!.id, readAt: null }),
      ])
      return { items: items.map(toNotificationOut), unread }
    },
  })

  r.add({
    method: 'post',
    path: '/v1/notifications/read',
    rule: anyone,
    body: ReadBody,
    handler: async ({ account, body }) => {
      const filter = { accountId: account!.id, readAt: null, ...(body.ids ? { _id: { $in: body.ids } } : {}) }
      await Notification.updateMany(filter, { readAt: deps.now() })
      return { ok: true }
    },
  })

  r.add({
    method: 'post',
    path: '/v1/me/push-tokens',
    rule: anyone,
    allowUnverified: true,
    body: PushTokenBody,
    handler: async ({ account, body }) => {
      // Move the token to the end (newest), then keep the last 5.
      await Account.updateOne({ _id: account!.id }, { $pull: { pushTokens: body.token } })
      await Account.updateOne({ _id: account!.id }, { $push: { pushTokens: { $each: [body.token], $slice: -MAX_TOKENS } } })
      return { ok: true }
    },
  })

  r.add({
    method: 'delete',
    path: '/v1/me/push-tokens',
    rule: anyone,
    allowUnverified: true,
    body: PushTokenBody,
    handler: async ({ account, body }) => {
      await Account.updateOne({ _id: account!.id }, { $pull: { pushTokens: body.token } })
      return { ok: true }
    },
  })
}
