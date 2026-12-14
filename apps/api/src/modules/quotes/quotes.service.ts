// Server quotes (spec §13): core's router and fares on the server's pack, core's matchToda on the TODA pack.
import type { QuoteBody, QuoteOut } from '@todago/contracts'
import { matchToda, quoteTrip, type DiscountKind } from '@todago/core'
import type { AppDeps } from '../../deps.ts'
import { fail } from '../../lib/errors.ts'
import { serverPack } from '../../lib/town-pack.ts'
import { PassengerProfile } from '../accounts/profiles.model.ts'
import { currentFares } from '../fares/fares.service.ts'
import { todaLines } from '../todas/todas.service.ts'
import { Quote, QUOTE_TTL_MS, type QuoteDoc } from './quote.model.ts'

const STATUS = { outside: 422, no_road: 422, no_route: 422, invalid_distance: 400, invalid_party_size: 400 } as const

export const toQuoteOut = (q: QuoteDoc): QuoteOut => ({
  quoteId: String(q._id),
  expiresAt: q.expiresAt.toISOString(),
  faresVersion: q.faresVersion,
  todaId: q.todaId ? String(q.todaId) : null,
  zone: q.zone,
  options: q.options,
})

/** The passenger's discount as core's fare input wants it, or null. */
async function discountOf(passengerId: string) {
  const d = (await PassengerProfile.findOne({ accountId: passengerId }, { discount: 1 }).lean())?.discount
  if (!d?.kind || !d.validUntil) return null
  return { kind: d.kind as DiscountKind, approved: d.status === 'approved', validUntil: d.validUntil }
}

export async function createQuote(deps: AppDeps, passengerId: string, body: QuoteBody): Promise<QuoteDoc> {
  const pack = serverPack(deps.config.packsDir)
  if (!pack) fail(503, 'pack_missing')
  const now = deps.now()
  const [fares, discount, todas] = await Promise.all([currentFares(now), discountOf(passengerId), todaLines()])
  const partySize = body.bookingType === 'GROUP' ? (body.partySize ?? 0) : 1
  const priced = quoteTrip(pack, body.pickup.point, body.dropoff.point, { bookingType: body.bookingType, partySize, discount, now }, fares.config)
  if (!priced.ok) fail(STATUS[priced.error], priced.error)
  const match = matchToda(body.pickup.point, body.dropoff.point, todas)
  const doc = await Quote.create({
    passengerId,
    pickup: body.pickup,
    dropoff: body.dropoff,
    bookingType: body.bookingType,
    partySize,
    options: priced.options.map((o, index) => ({ index, distanceM: o.route.distanceM, via: o.route.via, coords: o.route.coords, fare: o.quote })),
    faresVersion: fares.version,
    todaId: match.todaId,
    zone: match.zone,
    expiresAt: new Date(now.getTime() + QUOTE_TTL_MS),
  })
  return doc.toObject() as unknown as QuoteDoc
}
