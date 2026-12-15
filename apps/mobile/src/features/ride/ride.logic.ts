// What a ride screen shows (spec §14): the step, the title, the one next action, and whether cancel and chat are open.
import type { BookingOut } from '@todago/contracts'
import type { RideEvent } from '@todago/core'
import type { MsgKey } from '../../lib/i18n/index.ts'

/** The server's chat stays open this long after a ride ends (chat.routes.ts CHAT_GRACE_MS). */
export const CHAT_GRACE_MS = 3_600_000

const STEP: Partial<Record<BookingOut['status'], 0 | 1 | 2 | 3 | 4>> = { requested: 0, assigned: 1, arrived: 2, on_trip: 3, awaiting_payment: 4, completed: 4 }
const DRIVER_ACTIONS = ['arrive', 'board', 'drop_off', 'confirm_paid'] as const
const FINAL = new Set(['completed', 'cancelled', 'expired'])

export type Primary = (typeof DRIVER_ACTIONS)[number] | 'paid' | 'rate' | null

export interface RideView {
  step: 0 | 1 | 2 | 3 | 4 | null
  titleKey: MsgKey
  primary: Primary
  canCancel: boolean
  canChat: boolean
}

export function rideView(b: BookingOut, role: 'passenger' | 'driver', now: number): RideView {
  const final = FINAL.has(b.status)
  const step = b.status === 'cancelled' || b.status === 'expired' ? null : (STEP[b.status] ?? null)
  const driverTitle = role === 'driver' && ['assigned', 'arrived', 'on_trip', 'awaiting_payment', 'completed'].includes(b.status)
  const titleKey = (driverTitle ? `ride.d.${b.status}` : `ride.${b.status}`) as MsgKey

  let primary: Primary = null
  if (role === 'driver') primary = DRIVER_ACTIONS.find((e) => b.allowed.includes(e as RideEvent)) ?? null
  else if (b.status === 'awaiting_payment' && b.payment.method === 'gcash' && !b.payment.claimedAt) primary = 'paid'
  else if (b.status === 'completed') primary = 'rate'

  const withBoth = !!b.driver || role === 'driver'
  const inGrace = !!b.finishedAt && now - Date.parse(b.finishedAt) < CHAT_GRACE_MS
  const canChat = withBoth && b.status !== 'requested' && b.status !== 'expired' && (!final || inGrace)

  return { step, titleKey, primary, canCancel: b.allowed.includes('cancel'), canChat }
}

/** What the ride screen remembers locally. The screen stays mounted across rides (a Tabs child), so it is scoped by id. */
export interface RideLocal {
  id: string
  rated: boolean
  cancelling: boolean
  error: string | null
}

export function rideLocal(s: RideLocal | null, id: string): RideLocal {
  return s && s.id === id ? s : { id, rated: false, cancelling: false, error: null }
}
