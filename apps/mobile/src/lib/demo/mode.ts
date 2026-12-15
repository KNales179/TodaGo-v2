// Demo mode on the phone (spec §16): while on, the app's fetch and live connection answer from a DemoServer and
// nothing about the session is saved. Leaving stops every simulated timer.
import { useSyncExternalStore } from 'react'
import type { TokenStore } from '../api/session.ts'
import type { Town } from '../pack/pack.logic.ts'
import { realScheduler, type Scheduler } from './clock.ts'
import { demoFetch } from './fetch.ts'
import { DemoServer } from './server.ts'
import type { DemoRole } from './world.ts'

let current: { server: DemoServer; fetch: typeof fetch } | null = null
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((fn) => fn())
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}

/** Starts a fresh demo as `role`, replacing (and stopping) any demo already running. */
export function enterDemo(role: DemoRole, town: Town, sched: Scheduler = realScheduler()): DemoServer {
  current?.server.stop()
  const server = new DemoServer({ role, town, sched })
  current = { server, fetch: demoFetch(server) }
  tell()
  return server
}

export function leaveDemo(): void {
  if (!current) return
  current.server.stop()
  current = null
  tell()
}

export const isDemo = () => current !== null
export const demoServer = () => current?.server ?? null
export const currentDemoFetch = () => current?.fetch ?? null
/** The demo role while the phone demo is on, else null. */
export const useDemo = (): DemoRole | null => useSyncExternalStore(subscribe, () => current?.server.role ?? null)
export const subscribeDemo = subscribe

/** A fetch that goes to the demo while `demo()` gives one, and to the real network otherwise. */
export function switchFetch(real: typeof fetch, demo: () => typeof fetch | null): typeof fetch {
  return ((input: Parameters<typeof fetch>[0], init?: RequestInit) => (demo() ?? real)(input, init)) as typeof fetch
}

/** The real token store, except that nothing is saved while in the demo: a real session saved before stays. */
export function demoAwareStore(real: TokenStore, demo: () => boolean): TokenStore {
  return {
    load: () => real.load(),
    save: (t) => (demo() ? Promise.resolve() : real.save(t)),
  }
}
