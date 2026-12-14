import type { Role } from '@todago/contracts'
import type { Config } from './config.ts'
import type { Mailer } from './lib/mailer.ts'

/** The live connection hub (stage 2 Task 10). Optional so HTTP-only tests run without it. */
export interface Realtime {
  emitToAccount(id: string, event: string, data: unknown): void
  emitToRole(role: Role, event: string, data: unknown): void
  disconnectAccount(id: string): void
  close(): Promise<void>
}

export interface AppDeps {
  config: Config
  mailer: Mailer
  now: () => Date
  realtime?: Realtime
}
