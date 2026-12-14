// A driver's earnings (spec §13): the saved fare.total of completed rides, summed by Lucena day. Never recomputed.
import type { EarningsOut } from '@todago/contracts'
import { LUCENA_UTC_OFFSET_MIN, lucenaDay } from '@todago/core'
import { Booking } from '../bookings/booking.model.ts'

const DAY_MS = 86_400_000
export const MAX_EARNINGS_DAYS = 62

/** Midnight in Lucena at the start of `day` ('YYYY-MM-DD'), as a UTC instant. */
export const lucenaMidnight = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - LUCENA_UTC_OFFSET_MIN * 60_000)

export async function earnings(driverId: string, from: string, to: string): Promise<EarningsOut> {
  const start = lucenaMidnight(from)
  const end = new Date(lucenaMidnight(to).getTime() + DAY_MS)
  const rides = await Booking.find({ driverId, status: 'completed', finishedAt: { $gte: start, $lt: end } }, { fare: 1, finishedAt: 1 }).lean()
  const byDay = new Map<string, { rides: number; total: number }>()
  for (const r of rides) {
    const day = lucenaDay(r.finishedAt!)
    const cur = byDay.get(day) ?? { rides: 0, total: 0 }
    cur.rides += 1
    cur.total += (r.fare as { total: number } | null)?.total ?? 0
    byDay.set(day, cur)
  }
  const days = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, v]) => ({ day, ...v }))
  return { days, total: days.reduce((n, d) => n + d.total, 0) }
}
