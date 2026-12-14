// transition(): the one way a ride's status changes (spec §13). Core decides the move; this adds ownership,
// a compare-and-set on the status, the event log, hooks (seats, stops), socket updates and notifications.
import type { NotificationKind } from '@todago/contracts'
import { FINAL_STATUSES, nextStatus, type Actor, type RideEvent } from '@todago/core'
import mongoose from 'mongoose'
import type { AppDeps } from '../../deps.ts'
import { fail } from '../../lib/errors.ts'
import { notify } from '../notifications/notify.ts'
import { Booking, BookingEvent, type BookingDoc, type EventName } from './booking.model.ts'
import { bookingOut } from './booking-out.ts'

export interface ActorRef {
  kind: Actor
  id: string | null
}
export type AfterTransition = (deps: AppDeps, before: BookingDoc | null, after: BookingDoc, event: EventName, actor: ActorRef) => Promise<void>
/** Run after every move, in order: seat release (dispatch), stops (stops.ts) and the walk-in fare register here. */
export const afterTransition: AfterTransition[] = []

const ERR = { not_allowed: 409, wrong_actor: 403, reason_required: 400 } as const

const same = (a: mongoose.Types.ObjectId | null, id: string | null) => !!a && !!id && String(a) === id

/** The ride, if this actor may act on it: a passenger their own, a driver their own; anyone else gets not_found. */
export async function loadOwned(bookingId: string, actor: ActorRef): Promise<BookingDoc> {
  if (!/^[a-f0-9]{24}$/i.test(bookingId)) fail(404, 'not_found')
  const b = await Booking.findById(bookingId).lean<BookingDoc>()
  if (!b) fail(404, 'not_found')
  if (actor.kind === 'passenger' && !same(b.passengerId, actor.id)) fail(404, 'not_found')
  if (actor.kind === 'driver' && !same(b.driverId, actor.id)) fail(404, 'not_found')
  return b
}

export async function transition(
  deps: AppDeps,
  bookingId: string,
  event: RideEvent,
  actor: ActorRef,
  reason?: string,
  extra: { set?: Record<string, unknown> } = {},
): Promise<BookingDoc> {
  const before = await loadOwned(bookingId, actor)
  const move = nextStatus(before.status, event, actor.kind, reason)
  if (!move.ok) fail(ERR[move.error], move.error)
  const final = FINAL_STATUSES.includes(move.to)
  const now = deps.now()
  const after = await Booking.findOneAndUpdate(
    { _id: before._id, status: before.status },
    {
      $set: { status: move.to, ...extra.set, ...(final ? { finishedAt: now } : {}), ...(event === 'cancel' ? { cancelReason: reason!.trim() } : {}) },
      ...(final ? { $unset: { passengerActive: 1 } } : {}),
    },
    { new: true },
  ).lean<BookingDoc>()
  if (!after) fail(409, 'conflict')
  return finishTransition(deps, before, after, event, actor, reason)
}

/** Everything after the status write: event log, hooks, both sides' screens, notifications. Accept and walk-ins call it too. Returns the ride as the hooks left it. */
export async function finishTransition(deps: AppDeps, before: BookingDoc | null, after: BookingDoc, event: EventName, actor: ActorRef, reason?: string): Promise<BookingDoc> {
  await BookingEvent.create({
    bookingId: after._id,
    from: before?.status ?? null,
    to: after.status,
    event,
    actorKind: actor.kind,
    actorId: actor.id,
    reason: reason?.trim() || null,
    at: deps.now(),
  })
  // The move is already written: a failing side effect is logged (and the sweep repairs seats), never answered as an error.
  for (const hook of afterTransition) await safely(deps, 'hook', () => hook(deps, before, after, event, actor))
  const fresh = (await Booking.findById(after._id).lean<BookingDoc>()) ?? after
  await safely(deps, 'announce', () => announce(deps, fresh))
  await safely(deps, 'notify', () => notifyFor(deps, fresh, event, actor, reason))
  return fresh
}

async function safely(deps: AppDeps, what: string, fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn()
  } catch (err) {
    console.error(`after-transition ${what} failed`, err)
  }
}

/** Sends `ride:updated` with each side's own view. */
export async function announce(deps: AppDeps, b: BookingDoc): Promise<void> {
  if (!deps.realtime) return
  if (b.passengerId) deps.realtime.emitToAccount(String(b.passengerId), 'ride:updated', await bookingOut(b, 'passenger'))
  if (b.driverId) deps.realtime.emitToAccount(String(b.driverId), 'ride:updated', await bookingOut(b, 'driver'))
}

async function notifyFor(deps: AppDeps, b: BookingDoc, event: EventName, actor: ActorRef, reason?: string) {
  const bookingId = String(b._id)
  const passenger = b.passengerId ? String(b.passengerId) : null
  const send = (to: string | null, kind: NotificationKind, data: Record<string, unknown> = {}) => (to && to !== actor.id ? notify(deps, to, kind, { bookingId, ...data }) : undefined)
  if (event === 'accept') await send(passenger, 'ride_accepted')
  if (event === 'arrive') await send(passenger, 'driver_arrived')
  if (event === 'expire') await send(passenger, 'ride_expired')
  if (event === 'cancel') {
    await send(passenger, 'ride_cancelled', { reason: reason?.trim() })
    await send(b.driverId ? String(b.driverId) : null, 'ride_cancelled', { reason: reason?.trim() })
  }
}
