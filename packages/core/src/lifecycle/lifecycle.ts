// One status per ride, changed only through this table (docs/spec/rules.md §4).
// Whether the actor owns the ride is checked by the API, not here.

export type RideStatus = 'requested' | 'assigned' | 'arrived' | 'on_trip' | 'awaiting_payment' | 'completed' | 'expired' | 'cancelled'
export type RideEvent = 'accept' | 'arrive' | 'board' | 'drop_off' | 'confirm_paid' | 'expire' | 'cancel'
export type Actor = 'passenger' | 'driver' | 'admin' | 'system'

export type TransitionResult = { ok: true; to: RideStatus } | { ok: false; error: 'not_allowed' | 'wrong_actor' | 'reason_required' }

export const FINAL_STATUSES: readonly RideStatus[] = ['completed', 'expired', 'cancelled']

type Move = { to: RideStatus; actors: readonly Actor[] }
const cancel = (actors: readonly Actor[]): Move => ({ to: 'cancelled', actors })

const TRANSITIONS: Partial<Record<RideStatus, Partial<Record<RideEvent, Move>>>> = {
  requested: { accept: { to: 'assigned', actors: ['driver'] }, expire: { to: 'expired', actors: ['system'] }, cancel: cancel(['passenger', 'admin']) },
  assigned: { arrive: { to: 'arrived', actors: ['driver'] }, cancel: cancel(['passenger', 'driver', 'admin']) },
  arrived: { board: { to: 'on_trip', actors: ['driver'] }, cancel: cancel(['passenger', 'driver', 'admin']) },
  on_trip: { drop_off: { to: 'awaiting_payment', actors: ['driver'] }, cancel: cancel(['admin']) },
  awaiting_payment: { confirm_paid: { to: 'completed', actors: ['driver'] } },
}

export function nextStatus(from: RideStatus, event: RideEvent, actor: Actor, reason?: string): TransitionResult {
  const move = TRANSITIONS[from]?.[event]
  if (!move) return { ok: false, error: 'not_allowed' }
  if (!move.actors.includes(actor)) return { ok: false, error: 'wrong_actor' }
  if (event === 'cancel' && !reason?.trim()) return { ok: false, error: 'reason_required' }
  return { ok: true, to: move.to }
}

/** Events this actor may send for a ride in this status (decides which buttons a screen shows). */
export function allowedEvents(from: RideStatus, actor: Actor): RideEvent[] {
  const moves = TRANSITIONS[from] ?? {}
  return (Object.keys(moves) as RideEvent[]).filter((e) => moves[e]!.actors.includes(actor))
}
