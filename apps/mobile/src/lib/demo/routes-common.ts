// Demo routes both sides use (spec §16): health, sync, TODAs, fares, me, notifications, rides and chat.
import { CancelBody, CodeOnlyBody, DiscountBody, MessageBody, PatchMeBody, PayoutBody, type FareVersionOut, type SyncOut } from '@todago/contracts'
import { DEFAULT_FARE_CONFIG } from '@todago/core'
import type { DemoServer } from './server.ts'
import { DemoError, isFinal, parse, rideOut, type DemoRide, type Route } from './state.ts'
import { demoTodas } from './world.ts'
import { afterCancel } from './routes-driver.ts'

const ok = { ok: true }
const DEMO_CODE = '246810'
const CHAT_GRACE_MS = 3_600_000
const PAGE = 20

export const demoFares = (now: number): FareVersionOut => ({ version: 1, config: DEFAULT_FARE_CONFIG, effectiveFrom: new Date(now - 60 * 86_400_000).toISOString(), createdBy: null })

const newestFirst = (a: DemoRide, b: DemoRide) => b.requestedAt.localeCompare(a.requestedAt)

function chatOpen(s: DemoServer, r: DemoRide): boolean {
  if (!r.driver || !r.passenger || r.status === 'requested') return false
  if (!isFinal(r.status)) return true
  return !!r.finishedAt && s.now() - Date.parse(r.finishedAt) < CHAT_GRACE_MS
}

const CANNED = { driver: ['Sige po, malapit na ako.', 'Okay po!', 'Noted po, salamat!'], passenger: ['Okay po, salamat!', 'Nandito na po ako.', 'Sige po.'] }

export const commonRoutes: Route[] = [
  { method: 'GET', path: '/health', run: () => ({ ok: true, service: 'todago-demo' }) },
  { method: 'GET', path: '/v1/sync', run: (s): SyncOut => ({ townPack: null, todaPack: { version: 1 }, fares: { version: demoFares(s.now()).version } }) },
  { method: 'GET', path: '/v1/todas', run: () => ({ items: demoTodas() }) },
  { method: 'GET', path: '/v1/fares/current', run: (s) => demoFares(s.now()) },
  { method: 'POST', path: '/v1/auth/logout', run: () => ok },

  { method: 'GET', path: '/v1/me', run: (s) => s.me },
  {
    method: 'PATCH',
    path: '/v1/me',
    run: (s, _p, body) => {
      const b = parse(PatchMeBody, body)
      if (s.me.passenger) s.me = { ...s.me, passenger: { ...s.me.passenger, ...(b.name ? { name: b.name } : {}), ...(b.phone ? { phone: b.phone } : {}), ...(b.emergencyContact !== undefined ? { emergencyContact: b.emergencyContact ?? null } : {}) } }
      if (s.me.driver) s.me = { ...s.me, driver: { ...s.me.driver, ...(b.name ? { name: b.name } : {}), ...(b.phone ? { phone: b.phone } : {}), ...(b.trikeColor ? { trikeColor: b.trikeColor } : {}) } }
      return s.me
    },
  },
  {
    method: 'POST',
    path: '/v1/me/discount',
    run: (s, _p, body) => {
      const b = parse(DiscountBody, body)
      if (!s.me.passenger) throw new DemoError(403, 'forbidden')
      s.me = { ...s.me, passenger: { ...s.me.passenger, discount: { kind: b.kind, status: 'pending', validUntil: b.validUntil.toISOString() } } }
      return s.me
    },
  },
  {
    method: 'POST',
    path: '/v1/me/payout',
    run: (s, _p, body) => {
      s.pendingPayout = parse(PayoutBody, body).gcashNumber
      return { ok: true, demoCode: DEMO_CODE }
    },
  },
  {
    method: 'POST',
    path: '/v1/me/payout/confirm',
    run: (s, _p, body) => {
      if (parse(CodeOnlyBody, body).code !== DEMO_CODE || !s.pendingPayout) throw new DemoError(401, 'bad_code')
      if (s.me.driver) s.me = { ...s.me, driver: { ...s.me.driver, payout: { gcashNumber: s.pendingPayout } } }
      s.pendingPayout = null
      return s.me
    },
  },
  { method: 'GET', path: '/v1/me/invites', run: () => ({ items: [] }) },
  { method: 'POST', path: '/v1/me/push-tokens', run: () => ok },
  { method: 'DELETE', path: '/v1/me/push-tokens', run: () => ok },
  { method: 'GET', path: '/v1/notifications', run: (s) => ({ items: s.notes.slice(0, 50), unread: s.notes.filter((n) => !n.readAt).length }) },
  {
    method: 'POST',
    path: '/v1/notifications/read',
    run: (s, _p, body) => {
      const ids = (body as { ids?: string[] } | undefined)?.ids
      s.notes = s.notes.map((n) => (!ids || ids.includes(n.id) ? { ...n, readAt: n.readAt ?? s.iso() } : n))
      return ok
    },
  },

  { method: 'GET', path: '/v1/bookings/active', run: (s) => ({ items: [...s.rides.values()].filter((r) => !isFinal(r.status)).map((r) => rideOut(r, s.role)) }) },
  {
    method: 'GET',
    path: '/v1/bookings/history',
    run: (s, _p, _b, q) => {
      const all = [...s.rides.values()].filter((r) => isFinal(r.status)).sort(newestFirst)
      const before = q.get('before')
      const from = before ? all.findIndex((r) => r.id === before) + 1 : 0
      const items = all.slice(from, from + PAGE)
      return { items: items.map((r) => rideOut(r, s.role)), next: from + PAGE < all.length ? items.at(-1)!.id : null }
    },
  },
  { method: 'GET', path: '/v1/bookings/:id', run: (s, p) => ({ booking: rideOut(s.ride(p.id!), s.role) }) },
  {
    method: 'POST',
    path: '/v1/bookings/:id/cancel',
    run: (s, p, body) => {
      const r = s.move(p.id!, 'cancel', s.role, parse(CancelBody, body).reason)
      afterCancel(s, r)
      return { booking: rideOut(r, s.role) }
    },
  },
  {
    method: 'GET',
    path: '/v1/bookings/:id/messages',
    run: (s, p) => {
      s.ride(p.id!)
      return { items: s.messages.get(p.id!) ?? [], next: null }
    },
  },
  {
    method: 'POST',
    path: '/v1/bookings/:id/messages',
    status: 201,
    run: (s, p, body) => {
      const r = s.ride(p.id!)
      const { text } = parse(MessageBody, body)
      if (!chatOpen(s, r)) throw new DemoError(409, 'chat_closed')
      const message = s.say(r.id, s.role, text)
      // The other side answers once, a moment later.
      const other = s.role === 'passenger' ? 'driver' : 'passenger'
      const n = (s.messages.get(r.id) ?? []).filter((m) => m.from === s.role).length
      s.later(`chat:${r.id}`, 1500, () => s.say(r.id, other, CANNED[other][(n - 1) % CANNED[other].length]!))
      return { message }
    },
  },
]
