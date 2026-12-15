// The phone demo's stand-in for the server (spec §16): the same routes, shapes and error codes as the API, kept in
// memory, with simulated people driven by a Scheduler. Plain TypeScript, tested in node; nothing leaves the phone.
import type { MeOut, MessageOut, NotificationKind, NotificationOut } from '@todago/contracts'
import type { LngLat, RideEvent } from '@todago/core'
import type { Town } from '../pack/pack.logic.ts'
import type { Scheduler } from './clock.ts'
import { commonRoutes } from './routes-common.ts'
import { driverRoutes, type DriverSide } from './routes-driver.ts'
import { passengerRoutes, type DemoQuote } from './routes-passenger.ts'
import { DemoError, isFinal, moved, rideOut, type DemoRide, type Route } from './state.ts'
import { DEMO_HOME, DEMO_TERMINAL, demoHistory, demoMe, newId, type DemoRole } from './world.ts'

/** Routes the demo can't serve: signing in, appeals and uploads need the real server. */
const DEMO_ONLY = /^\/v1\/(auth\/(?!logout$)|appeals|uploads\/)|^\/v1\/me\/documents$/

export class DemoServer {
  readonly role: DemoRole
  readonly town: Town
  readonly sched: Scheduler
  me: MeOut
  rides = new Map<string, DemoRide>()
  quotes = new Map<string, DemoQuote>()
  messages = new Map<string, MessageOut[]>()
  notes: NotificationOut[] = []
  /** Where the demo person is: the passenger's fixed spot, or the driver's trike as the demo moves it. */
  position: LngLat
  driver: DriverSide
  pendingPayout: string | null = null
  private routes: Route[]
  private listeners = new Set<(event: string, data: unknown) => void>()
  private timers = new Map<string, (() => void)[]>()
  private stopped = false

  constructor(o: { role: DemoRole; town: Town; sched: Scheduler }) {
    this.role = o.role
    this.town = o.town
    this.sched = o.sched
    this.me = demoMe(o.role, o.sched.now())
    this.position = o.role === 'passenger' ? DEMO_HOME.point : DEMO_TERMINAL
    this.driver = { online: false, offers: new Map(), skipped: new Set(), stopOrder: [], lastFixAt: null }
    for (const r of demoHistory(o.role, o.town, o.sched.now())) this.rides.set(r.id, r)
    this.routes = [...commonRoutes, ...passengerRoutes, ...driverRoutes]
  }

  now = () => this.sched.now()
  iso = () => new Date(this.sched.now()).toISOString()

  on(fn: (event: string, data: unknown) => void): () => void {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }
  emit(event: string, data: unknown): void {
    if (!this.stopped) for (const fn of this.listeners) fn(event, data)
  }
  myPosition = (): LngLat => this.position

  /** Answers one request the way the API would. */
  async handle(method: string, url: string, body: unknown): Promise<{ status: number; body: unknown }> {
    const [path, search] = url.split('?') as [string, string | undefined]
    try {
      if (DEMO_ONLY.test(path)) throw new DemoError(403, 'demo_only')
      for (const r of this.routes) {
        if (r.method !== method) continue
        const params = match(r.path, path)
        if (params) return { status: r.status ?? 200, body: await r.run(this, params, body, new URLSearchParams(search ?? '')) }
      }
      throw new DemoError(404, 'not_found')
    } catch (err) {
      if (err instanceof DemoError) return { status: err.status, body: { error: err.code, ...err.extra } }
      throw err
    }
  }

  /** Stops every simulation; nothing fires afterwards. */
  stop(): void {
    this.stopped = true
    this.sched.stopAll()
    this.timers.clear()
  }

  // Timers kept per ride, so cancelling a ride stops its simulation.
  later(key: string, ms: number, fn: () => void): void {
    this.keep(key, this.sched.after(ms, () => !this.stopped && fn()))
  }
  every(key: string, ms: number, fn: () => void): () => void {
    const cancel = this.sched.every(ms, () => !this.stopped && fn())
    this.keep(key, cancel)
    return cancel
  }
  stopTimers(key: string): void {
    for (const cancel of this.timers.get(key) ?? []) cancel()
    this.timers.delete(key)
  }
  private keep(key: string, cancel: () => void) {
    this.timers.set(key, [...(this.timers.get(key) ?? []), cancel])
  }

  ride(id: string): DemoRide {
    const r = this.rides.get(id)
    if (!r) throw new DemoError(404, 'not_found')
    return r
  }
  /** Saves the ride and tells the demo person's screen, as `ride:updated` does. */
  save(r: DemoRide): DemoRide {
    this.rides.set(r.id, r)
    this.emit('ride:updated', rideOut(r, this.role))
    return r
  }
  /** One lifecycle move by `actor`; a final ride stops its simulation. */
  move(id: string, event: RideEvent, actor: 'passenger' | 'driver' | 'system', reason?: string, extra: Partial<DemoRide> = {}): DemoRide {
    const r = this.save({ ...moved(this.ride(id), event, actor, this.now(), reason), ...extra })
    if (isFinal(r.status)) this.stopTimers(id)
    return r
  }

  say(bookingId: string, from: 'passenger' | 'driver', text: string): MessageOut {
    const m: MessageOut = { id: newId(), bookingId, from, text, at: this.iso() }
    this.messages.set(bookingId, [...(this.messages.get(bookingId) ?? []), m])
    if (from !== this.role) this.emit('chat:message', m)
    return m
  }

  notify(kind: NotificationKind, title: string, body: string, data: Record<string, unknown> = {}): void {
    this.notes.unshift({ id: newId(), kind, title, body, data, readAt: null, at: this.iso() })
  }
}

/** Route params from a pattern like /v1/bookings/:id/cancel, or null when it doesn't match. */
function match(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/')
  const b = path.split('/')
  if (a.length !== b.length) return null
  const params: Record<string, string> = {}
  for (let i = 0; i < a.length; i++) {
    if (a[i]!.startsWith(':')) params[a[i]!.slice(1)] = decodeURIComponent(b[i]!)
    else if (a[i] !== b[i]) return null
  }
  return params
}
