// The intro and the server's wake-up (spec §14): the intro plays once, then the pin floats until /health answers,
// saying "Waking the server…" after 3 s, and the app opens offline after 60 s with no answer.
export const WAKING_AFTER_MS = 3000
export const OFFLINE_AFTER_MS = 60_000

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

export type RootScreen = 'intro' | 'download' | 'app'

/**
 * What the root shows (option A: internet for the first open). With no town pack yet, the download screen comes as
 * soon as the intro has played: it needs the internet, not the API, so it never waits for the server to wake.
 */
export function rootScreen(s: { demo: boolean; boot: { hasTown: boolean } | null; step: WakeStep; introDone: boolean }): RootScreen {
  if (s.demo) return 'app'
  if (!s.boot) return 'intro'
  if (!s.boot.hasTown) return s.introDone ? 'download' : 'intro'
  return s.step === 'intro' || s.step === 'idle' || s.step === 'idle_waking' ? 'intro' : 'app'
}
