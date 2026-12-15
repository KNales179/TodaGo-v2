// A month of past rides along the sample lines (spec §16), priced by core at the default fares.
import { quoteTrip, type FareInput, type FareQuote, type LngLat, type LoadedPack } from '@todago/core'
import { between, pick, rng } from './rng.ts'
import type { SampleToda } from './todas.ts'

export interface TripPlace {
  point: LngLat
  label: string
}
export interface SampleTrip {
  kind: 'CLASSIC' | 'GROUP' | 'SOLO'
  partySize: number
  pickup: TripPlace
  dropoff: TripPlace
  route: LngLat[]
  distanceM: number
  fare: FareQuote
  requestedAt: Date
  finishedAt: Date
  status: 'completed' | 'cancelled'
  todaKey: string
  payment: 'cash' | 'gcash'
}

const DAY = 86_400_000
const LUCENA_OFFSET = 8 * 3_600_000

/** The places a line serves, in order: its start (named after the line's first part), then its stops. */
export function linePlaces(line: SampleToda['lines'][number]): TripPlace[] {
  return [{ point: line.path[0]!, label: line.name.split(' – ')[0]! }, ...line.stops.map((s) => ({ point: s.point, label: s.name }))]
}

/** A time on a Lucena day `daysAgo` before `now`, between 6:00 and 21:00 Lucena time. */
function dayTime(now: Date, daysAgo: number, r: () => number): Date {
  const lucenaMidnight = Math.floor((now.getTime() + LUCENA_OFFSET) / DAY) * DAY - LUCENA_OFFSET
  return new Date(lucenaMidnight - daysAgo * DAY + between(r, 6, 21) * 3_600_000)
}

export function sampleTrips(pack: LoadedPack, todas: SampleToda[], now: Date, opts: { count: number; seed: number; discount?: FareInput['discount'] }): SampleTrip[] {
  const r = rng(opts.seed)
  const out: SampleTrip[] = []
  for (let tries = 0; out.length < opts.count && tries < opts.count * 10; tries++) {
    const toda = pick(r, todas)
    const places = linePlaces(pick(r, toda.lines))
    const i = Math.floor(r() * (places.length - 1))
    const j = i + 1 + Math.floor(r() * (places.length - 1 - i))
    const [from, to] = r() < 0.5 ? [places[i]!, places[j]!] : [places[j]!, places[i]!]
    const roll = r()
    const kind = roll < 0.7 ? 'CLASSIC' : roll < 0.85 ? 'GROUP' : 'SOLO'
    const partySize = kind === 'GROUP' ? 2 + Math.floor(r() * 3) : 1
    let requestedAt = dayTime(now, Math.floor(r() * 30), r)
    if (requestedAt.getTime() > now.getTime() - 3_600_000) requestedAt = new Date(requestedAt.getTime() - DAY)
    const cancelled = r() < 0.15
    const finishedAt = new Date(requestedAt.getTime() + (cancelled ? between(r, 1, 4) : between(r, 6, 25)) * 60_000)
    const payment = r() < 0.75 ? 'cash' : 'gcash'
    const q = quoteTrip(pack, from.point, to.point, { bookingType: kind, partySize, discount: opts.discount ?? null, now: requestedAt })
    if (!q.ok) continue
    const best = q.options[0]!
    out.push({
      kind,
      partySize,
      pickup: from,
      dropoff: to,
      route: best.route.coords,
      distanceM: best.route.distanceM,
      fare: best.quote,
      requestedAt,
      finishedAt,
      status: cancelled ? 'cancelled' : 'completed',
      todaKey: toda.key,
      payment,
    })
  }
  return out
}
