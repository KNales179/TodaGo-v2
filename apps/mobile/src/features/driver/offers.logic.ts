// The offer countdown and the stop order (spec §14).

/** Whole seconds until the offer expires, never below 0. */
export function secondsLeft(expiresAt: string, now: number): number {
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000))
}

export const offerExpired = (expiresAt: string, now: number) => Date.parse(expiresAt) <= now

/** The stop list with `id` moved one place up (-1) or down (1); the ends stay put. */
export function moveStop(order: string[], id: string, dir: -1 | 1): string[] {
  const i = order.indexOf(id)
  const j = i + dir
  if (i < 0 || j < 0 || j >= order.length) return order
  const next = order.slice()
  next[i] = order[j]!
  next[j] = id
  return next
}
