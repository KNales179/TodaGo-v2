// The demo's ride records and how they change (spec §16): core's lifecycle decides every move, as on the server.
import type { BookingOut } from '@todago/contracts'
import { allowedEvents, FINAL_STATUSES, nextStatus, type Actor, type RideEvent, type RideStatus } from '@todago/core'
import type { DemoServer } from './server.ts'

export type DemoRide = Omit<BookingOut, 'allowed'>

export class DemoError extends Error {
  status: number
  code: string
  extra: Record<string, unknown>
  constructor(status: number, code: string, extra: Record<string, unknown> = {}) {
    super(code)
    this.status = status
    this.code = code
    this.extra = extra
  }
}

/** The viewer's copy: the passenger sees the driver's card, the driver sees the passenger's. */
export const rideOut = (r: DemoRide, viewer: 'passenger' | 'driver'): BookingOut => ({
  ...r,
  driver: viewer === 'passenger' ? r.driver : null,
  passenger: viewer === 'driver' ? r.passenger : null,
  allowed: allowedEvents(r.status, viewer),
})

export const isFinal = (s: RideStatus) => FINAL_STATUSES.includes(s)

const ERR = { not_allowed: 409, wrong_actor: 403, reason_required: 400 } as const

/** The ride after `event` by `actor`, or a DemoError with the server's code. Stops are marked done as they pass. */
export function moved(r: DemoRide, event: RideEvent, actor: Actor, now: number, reason?: string): DemoRide {
  const m = nextStatus(r.status, event, actor, reason)
  if (!m.ok) throw new DemoError(ERR[m.error], m.error)
  const at = new Date(now).toISOString()
  const next: DemoRide = { ...r, status: m.to }
  if (isFinal(m.to)) next.finishedAt = at
  if (event === 'cancel') next.cancelReason = reason!.trim()
  if (event === 'board') next.stops = r.stops.map((s) => (s.kind === 'pickup' ? { ...s, doneAt: at } : s))
  if (event === 'drop_off') next.stops = r.stops.map((s) => (s.kind === 'dropoff' ? { ...s, doneAt: at } : s))
  if (event === 'confirm_paid') next.payment = { ...r.payment, confirmedAt: at }
  return next
}

/** One demo route: a method, a path pattern (`:id` params) and what it answers. */
export interface Route {
  method: string
  path: string
  status?: number
  run(s: DemoServer, params: Record<string, string>, body: unknown, query: URLSearchParams): unknown
}

type Parsed<T> = { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } }

/** A request body checked with the contract's schema, as the API does. */
export function parse<T>(schema: { safeParse(v: unknown): Parsed<T> }, body: unknown): T {
  const r = schema.safeParse(body ?? {})
  if (!r.success) throw new DemoError(400, 'validation_failed', { issues: r.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })) })
  return r.data
}
