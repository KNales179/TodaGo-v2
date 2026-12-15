import type { Role } from '@todago/contracts'
import type { Config } from './config.ts'
import type { Mailer } from './lib/mailer.ts'

/** The live connection hub (stage 2 Task 10). Optional so HTTP-only tests run without it. */
export interface Realtime {
  emitToAccount(id: string, event: string, data: unknown): void
  emitToRole(role: Role, event: string, data: unknown): void
  disconnectAccount(id: string): void
  /** Drops every socket (the nightly demo reset). */
  disconnectAll(): void
  /** True while the account has at least one live socket (decides whether a push is needed). */
  isConnected(id: string): boolean
  close(): Promise<void>
}

/** Sends phone push notifications (Expo in production, memory in tests). */
export interface PushSender {
  send(tokens: string[], msg: PushMessage): Promise<void>
}
export interface PushMessage {
  title: string
  body: string
  data?: Record<string, unknown>
}

export interface AppDeps {
  config: Config
  mailer: Mailer
  now: () => Date
  push: PushSender
  realtime?: Realtime
}
