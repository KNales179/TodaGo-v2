// How live events change cached server data (spec §14). Pure, so the order rules are tested in node.
import type { BookingOut, MessageOut, OfferOut } from '@todago/contracts'
import type { RideStatus } from '@todago/core'

const RANK: Record<RideStatus, number> = { requested: 0, assigned: 1, arrived: 2, on_trip: 3, awaiting_payment: 4, completed: 5, cancelled: 5, expired: 5 }
export const isFinal = (s: RideStatus) => RANK[s] === 5

/** The ride further along its lifecycle; a tie goes to the incoming one (payment claims, meter, stops). */
export function newerBooking(cached: BookingOut | undefined, incoming: BookingOut): BookingOut {
  if (!cached) return incoming
  return RANK[cached.status] > RANK[incoming.status] ? cached : incoming
}

/** The active-rides list after an update: replaced in place, appended when new, removed when final. */
export function upsertActive(list: BookingOut[] | undefined, b: BookingOut): BookingOut[] {
  const l = list ?? []
  const i = l.findIndex((x) => x.id === b.id)
  const next = newerBooking(i >= 0 ? l[i] : undefined, b)
  if (isFinal(next.status)) return l.filter((x) => x.id !== b.id)
  if (i < 0) return [...l, next]
  return l.map((x, j) => (j === i ? next : x))
}

export function mergeOffers(list: OfferOut[] | undefined, o: OfferOut): OfferOut[] {
  const l = list ?? []
  return l.some((x) => x.bookingId === o.bookingId) ? l.map((x) => (x.bookingId === o.bookingId ? o : x)) : [...l, o]
}

export const dropOffer = (list: OfferOut[] | undefined, bookingId: string): OfferOut[] => (list ?? []).filter((o) => o.bookingId !== bookingId)

export function appendMessage(list: MessageOut[] | undefined, m: MessageOut): MessageOut[] {
  const l = list ?? []
  if (l.some((x) => x.id === m.id)) return l
  return [...l, m].sort((a, b) => a.at.localeCompare(b.at))
}
