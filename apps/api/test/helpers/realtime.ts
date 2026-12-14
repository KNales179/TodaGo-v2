import type { Realtime } from '../../src/deps.ts'

export interface Emitted {
  to: string
  event: string
  data: unknown
}

/** A Realtime that records what it would send. `live` holds the account ids treated as connected. */
export function fakeRealtime() {
  const emitted: Emitted[] = []
  const live = new Set<string>()
  const rt: Realtime & { emitted: Emitted[]; live: Set<string>; to: (id: string, event?: string) => unknown[] } = {
    emitted,
    live,
    emitToAccount: (id, event, data) => void emitted.push({ to: `account:${id}`, event, data }),
    emitToRole: (role, event, data) => void emitted.push({ to: `role:${role}`, event, data }),
    disconnectAccount: () => {},
    isConnected: (id) => live.has(id),
    close: async () => {},
    /** Payloads sent to one account, optionally of one event. */
    to: (id, event) => emitted.filter((e) => e.to === `account:${id}` && (!event || e.event === event)).map((e) => e.data),
  }
  return rt
}
