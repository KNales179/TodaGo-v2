// Earnings periods in Lucena days, the same days the server counts (core lucenaDay, UTC+8).
import { lucenaDay } from '@todago/core'

const DAY_MS = 86_400_000

export const dayRange = (now: number) => {
  const d = lucenaDay(new Date(now))
  return { from: d, to: d }
}

export const weekRange = (now: number) => ({ from: lucenaDay(new Date(now - 6 * DAY_MS)), to: lucenaDay(new Date(now)) })
