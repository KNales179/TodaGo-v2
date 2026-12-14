// notify(): store a notification, send it on the socket, and push it when the phone has no live socket (spec §13).
import type { NotificationKind } from '@todago/contracts'
import type { AppDeps, PushMessage } from '../../deps.ts'
import { Account } from '../accounts/account.model.ts'
import { Notification, toNotificationOut, type NotificationDoc } from './notification.model.ts'

type Text = (data: Record<string, unknown>) => { title: string; body: string }

const TEXT: Record<NotificationKind, Text> = {
  ride_accepted: () => ({ title: 'Driver on the way', body: 'A driver accepted your ride.' }),
  driver_arrived: () => ({ title: 'Your driver is here', body: 'Your driver has arrived at the pickup.' }),
  ride_cancelled: (d) => ({ title: 'Ride cancelled', body: d.reason ? `The ride was cancelled: ${String(d.reason)}` : 'The ride was cancelled.' }),
  ride_expired: () => ({ title: 'No driver found', body: 'No driver took your ride in 5 minutes. You can book again.' }),
  payment_claimed: () => ({ title: 'Passenger says paid', body: 'Check your GCash, then confirm the payment.' }),
  report_closed: (d) => ({ title: 'Report update', body: `Your report was ${d.status === 'resolved' ? 'resolved' : 'dismissed'}.` }),
  appeal_decided: (d) => ({ title: 'Appeal decided', body: `Your appeal was ${d.decision === 'approved' ? 'approved' : 'rejected'}.` }),
  discount_decided: (d) => ({ title: 'Discount ID reviewed', body: `Your discount ID was ${d.decision === 'approved' ? 'approved' : 'rejected'}.` }),
  verification_decided: (d) => ({ title: 'Driver documents reviewed', body: `Your documents were ${d.decision === 'approved' ? 'approved' : 'rejected'}.` }),
  discount_expired: () => ({ title: 'Discount expired', body: 'Your discount ID has expired. Send a new one to keep the discount.' }),
}

/** Push to an account's phones, but only when it has no live socket. A push failure is logged, never thrown. */
export async function pushOnly(deps: AppDeps, accountId: string, msg: PushMessage): Promise<void> {
  if (deps.realtime?.isConnected(accountId)) return
  try {
    const acc = await Account.findById(accountId, { pushTokens: 1 }).lean<{ pushTokens?: string[] }>()
    if (acc?.pushTokens?.length) await deps.push.send(acc.pushTokens, msg)
  } catch (err) {
    console.warn(`push to ${accountId} failed: ${(err as Error).message}`)
  }
}

export async function notify(deps: AppDeps, accountId: string, kind: NotificationKind, data: Record<string, unknown>): Promise<void> {
  const text = TEXT[kind](data)
  const doc = (await Notification.create({ accountId, kind, ...text, data, at: deps.now() })).toObject() as unknown as NotificationDoc
  deps.realtime?.emitToAccount(accountId, 'notification', toNotificationOut(doc))
  await pushOnly(deps, accountId, { ...text, data: { kind, ...data } })
}
