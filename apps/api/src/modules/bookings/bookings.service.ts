// Booking a ride from a server quote, and reading rides (spec §13).
import type { BookBody } from '@todago/contracts'
import { FINAL_STATUSES } from '@todago/core'
import mongoose from 'mongoose'
import type { AppDeps } from '../../deps.ts'
import { fail } from '../../lib/errors.ts'
import { objectId } from '../accounts/me.service.ts'
import { Quote, type QuoteDoc } from '../quotes/quote.model.ts'
import { toQuoteOut } from '../quotes/quotes.service.ts'
import { ACTIVE_STATUSES, Booking, type BookingDoc } from './booking.model.ts'
import type { Viewer } from './booking-out.ts'
import { finishTransition } from './transition.ts'

/** Run after a booking is created: dispatch registers its first offers here. */
export const onBooked: ((deps: AppDeps, b: BookingDoc) => Promise<void>)[] = []

const isDuplicate = (err: unknown) => (err as { code?: number })?.code === 11000

export const newStopId = () => new mongoose.Types.ObjectId().toHexString()

export async function createBooking(deps: AppDeps, passengerId: string, body: BookBody): Promise<BookingDoc> {
  const now = deps.now()
  const quote = await Quote.findOne({ _id: objectId(body.quoteId), passengerId }).lean<QuoteDoc>()
  if (!quote) fail(404, 'not_found')
  if (quote.expiresAt.getTime() <= now.getTime()) fail(409, 'quote_expired')
  const option = quote.options[body.optionIndex]
  if (!option) fail(400, 'validation_failed', { issues: [{ path: 'optionIndex', message: 'The quote has no such option' }] })
  if (body.expectTotal !== undefined && body.expectTotal !== option.fare.total) fail(409, 'fare_changed', { quote: toQuoteOut(quote) })
  // One atomic claim first: a double tap of the same quote always answers quote_used.
  const claimed = await Quote.findOneAndUpdate({ _id: quote._id, usedAt: null }, { usedAt: now })
  if (!claimed) fail(409, 'quote_used')
  if (await Booking.exists({ passengerActive: passengerId })) {
    await Quote.updateOne({ _id: quote._id }, { usedAt: null })
    fail(409, 'active_ride_exists')
  }
  let doc
  try {
    doc = await Booking.create({
      kind: quote.bookingType,
      status: 'requested',
      passengerId,
      passengerActive: passengerId,
      partySize: quote.partySize,
      pickup: quote.pickup,
      dropoff: quote.dropoff,
      route: option.coords,
      distanceM: option.distanceM,
      todaId: quote.todaId,
      zone: quote.zone,
      fare: option.fare,
      faresVersion: quote.faresVersion,
      quoteId: quote._id,
      payment: { method: body.payment },
      bookedFor: body.bookedFor ?? null,
      stops: [
        { id: newStopId(), kind: 'pickup', point: quote.pickup.point, label: quote.pickup.label },
        { id: newStopId(), kind: 'dropoff', point: quote.dropoff.point, label: quote.dropoff.label },
      ],
      requestedAt: now,
    })
  } catch (err) {
    // Another booking became active between the check and the insert: give the quote back.
    await Quote.updateOne({ _id: quote._id }, { usedAt: null })
    if (isDuplicate(err)) fail(409, 'active_ride_exists')
    throw err
  }
  const b = doc.toObject() as unknown as BookingDoc
  await finishTransition(deps, null, b, 'book', { kind: 'passenger', id: passengerId })
  for (const hook of onBooked) await hook(deps, b)
  return b
}

/** Which side a caller is on, from their roles. */
export function viewerOf(roles: readonly string[]): Viewer {
  if (roles.includes('admin') || roles.includes('superAdmin')) return 'admin'
  if (roles.includes('driver') || roles.includes('president')) return 'driver'
  return 'passenger'
}

const ownerFilter = (viewer: Viewer, id: string) => (viewer === 'driver' ? { driverId: id } : { passengerId: id })

export async function activeRides(viewer: Viewer, id: string): Promise<BookingDoc[]> {
  return Booking.find({ ...ownerFilter(viewer, id), status: { $in: ACTIVE_STATUSES } }).sort({ _id: -1 }).lean<BookingDoc[]>()
}

export const HISTORY_PAGE = 20

export async function history(viewer: Viewer, id: string, before?: string): Promise<{ items: BookingDoc[]; next: string | null }> {
  const filter: Record<string, unknown> = { ...ownerFilter(viewer, id), status: { $in: FINAL_STATUSES } }
  if (before) filter._id = { $lt: objectId(before) }
  const rows = await Booking.find(filter).sort({ _id: -1 }).limit(HISTORY_PAGE + 1).lean<BookingDoc[]>()
  const items = rows.slice(0, HISTORY_PAGE)
  return { items, next: rows.length > HISTORY_PAGE ? String(items.at(-1)!._id) : null }
}
