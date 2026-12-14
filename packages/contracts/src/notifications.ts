// In-app notifications and Expo push tokens (spec §13).
import { z } from 'zod'
import { ObjectIdSchema } from './common.ts'

export const NOTIFICATION_KINDS = [
  'ride_accepted',
  'driver_arrived',
  'ride_cancelled',
  'ride_expired',
  'payment_claimed',
  'report_closed',
  'appeal_decided',
  'discount_decided',
  'verification_decided',
  'discount_expired',
] as const
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]

export const PushTokenBody = z.object({ token: z.string().trim().max(200).regex(/^ExponentPushToken\[.+\]$/, 'An Expo push token') })
export const ReadBody = z.object({ ids: z.array(ObjectIdSchema).max(200).optional() })

export interface NotificationOut {
  id: string
  kind: NotificationKind
  title: string
  body: string
  data: Record<string, unknown>
  readAt: string | null
  at: string
}
export interface NotificationsOut {
  items: NotificationOut[]
  unread: number
}
