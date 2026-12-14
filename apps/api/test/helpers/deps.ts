import { memoryMailer } from '../../src/lib/mailer.ts'
import { memoryPush } from '../../src/modules/notifications/push.ts'
import type { AppDeps } from '../../src/deps.ts'
import type { Config } from '../../src/config.ts'

export const TEST_CONFIG: Config = {
  port: 0,
  mongoUri: 'mongodb://unused',
  jwtSecret: 'test-jwt-secret-that-is-at-least-32-chars',
  codeSecret: 'test-code-secret-that-is-at-least-32-chars',
  brevoKey: null,
  mailFromEmail: null,
  mailFromName: 'TODA-GO',
  demoMode: false,
  packsDir: '../../packs',
  corsOrigins: [],
  rateLimit: false,
  cloudinary: null,
}

/** Deps for one test: an in-memory mailer and a clock tests can move (`deps.clock.at`). */
export function testDeps(over: Partial<Config> = {}) {
  const mailer = memoryMailer()
  const push = memoryPush()
  const clock = { at: new Date('2026-12-14T08:00:00Z') }
  const deps: AppDeps & { mailer: typeof mailer; push: { sent: typeof push.sent } & AppDeps['push']; clock: typeof clock } = {
    config: { ...TEST_CONFIG, ...over },
    mailer,
    push,
    now: () => new Date(clock.at),
    clock,
  }
  return deps
}
