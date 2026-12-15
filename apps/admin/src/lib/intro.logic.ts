// The intro and the server's wake-up (spec §15, as on the phone): the intro plays once, then the pin floats until
// /health answers, saying "Waking the server…" after 3 s; the site opens offline after 60 s with no answer.
export const INTRO_MS = 1700
export const WAKING_AFTER_MS = 3000
export const OFFLINE_AFTER_MS = 60_000
export const INTRO_SEEN_KEY = 'todago.admin.intro'

export type WakeStep = 'intro' | 'idle' | 'idle_waking' | 'done' | 'offline'

export interface WakeState {
  startedAt: number
  answeredAt: number | null
  introDoneAt: number | null
}

export function wakeStep(s: WakeState, now: number): WakeStep {
  if (s.answeredAt !== null && s.introDoneAt !== null) return 'done'
  if (s.answeredAt === null && now - s.startedAt >= OFFLINE_AFTER_MS) return 'offline'
  if (s.introDoneAt === null) return 'intro'
  return now - s.introDoneAt >= WAKING_AFTER_MS ? 'idle_waking' : 'idle'
}
