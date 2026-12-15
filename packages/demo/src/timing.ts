// Demo timings (spec §16), in milliseconds.

/** Server: a ride still requested this long after booking is taken by a bot. */
export const BOT = {
  AFTER_MS: 20_000,
  BOARD_AFTER_MS: 10_000,
  CASH_AFTER_MS: 5_000,
  GCASH_GIVE_UP_MS: 60_000,
  /** With no sample terminal within this of the pickup, the bot starts this far from it. */
  TERMINAL_MAX_M: 3_000,
  START_M: 400,
} as const

/** Phone demo: the simulated driver and passengers. */
export const PHONE = {
  ACCEPT_AFTER_MS: 6_000,
  BOARD_AFTER_MS: 4_000,
  CASH_AFTER_MS: 3_000,
  GCASH_AFTER_MS: 2_000,
  FIRST_REQUEST_MS: 3_000,
  REQUEST_EVERY_MS: 20_000,
  MAX_OPEN_OFFERS: 2,
  TICK_MS: 1_000,
} as const
