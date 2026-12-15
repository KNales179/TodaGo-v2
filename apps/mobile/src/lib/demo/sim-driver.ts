// The passenger demo's simulated driver (spec §16): accepts after 6 s, greets, drives the real road route from the
// nearest sample terminal to the pickup at 10 m/s, arrives, boards 4 s later, drives the ride's route, drops off,
// and is paid (cash 3 s later; GCash 2 s after "I've paid").
import { haversineM, legRoute, type LngLat } from '@todago/core'
import { BOT, DEMO_SPEED_MS, PHONE, SAMPLE_TODAS, pathLengthM, pointAlong } from '@todago/demo'
import type { DemoServer } from './server.ts'
import type { DemoRide } from './state.ts'
import { driverCard, HOME_TODA } from './world.ts'

export const seatsOf = (r: Pick<DemoRide, 'kind' | 'partySize'>, capacity = 4) => (r.kind === 'GROUP' ? r.partySize : r.kind === 'SOLO' ? capacity : 1)
export const todaKeyOf = (todaId: string | null) => (todaId?.startsWith('toda-') ? todaId.slice(5) : null)

export function stopsFor(r: DemoRide): DemoRide['stops'] {
  return [
    { id: `${r.id}-p`, bookingId: r.id, kind: 'pickup', point: r.pickup.point, label: r.pickup.label, doneAt: null },
    { id: `${r.id}-d`, bookingId: r.id, kind: 'dropoff', point: r.dropoff.point, label: r.dropoff.label, doneAt: null },
  ]
}

/** Where a simulated trike comes from: the nearest sample terminal within 3 km, else 400 m north of the pickup. */
export function startNear(p: LngLat): LngLat {
  const near = SAMPLE_TODAS.map((t) => ({ at: t.terminal, d: haversineM(...t.terminal, ...p) })).sort((a, b) => a.d - b.d)[0]!
  return near.d <= BOT.TERMINAL_MAX_M ? near.at : [p[0], p[1] + BOT.START_M / 110_600]
}

/** Moves along `path` at demo speed, one point a second, then calls `done`. Timers are kept under `key`. */
export function drive(s: DemoServer, key: string, path: LngLat[], onPoint: (p: LngLat) => void, done: () => void): void {
  const started = s.now()
  const length = pathLengthM(path)
  onPoint(path[0]!)
  const cancel = s.every(key, PHONE.TICK_MS, () => {
    const travelled = (DEMO_SPEED_MS * (s.now() - started)) / 1000
    onPoint(pointAlong(path, travelled))
    if (travelled >= length) {
      cancel()
      done()
    }
  })
}

export const routeOf = (r: DemoRide): LngLat[] => (r.route.length >= 2 ? r.route : [r.pickup.point, r.dropoff.point])

/** Confirms a GCash ride 2 s after the passenger says they've paid (also used by POST /paid). */
export const confirmGcashSoon = (s: DemoServer, id: string) => s.later(id, PHONE.GCASH_AFTER_MS, () => s.move(id, 'confirm_paid', 'driver'))

export function simulateDriver(s: DemoServer, id: string): void {
  const where = (point: LngLat) => s.emit('ride:driver_location', { bookingId: id, point })
  s.later(id, PHONE.ACCEPT_AFTER_MS, () => {
    const r = s.rides.get(id)
    if (!r || r.status !== 'requested') return
    const card = driverCard(todaKeyOf(r.todaId) ?? HOME_TODA.key)
    s.move(id, 'accept', 'driver', undefined, {
      driver: card,
      acceptedAt: s.iso(),
      seats: seatsOf(r),
      stops: stopsFor(r),
      payment: { ...r.payment, gcashNumber: r.payment.method === 'gcash' ? card.phone : null },
    })
    s.notify('ride_accepted', 'Driver on the way', `${card.name} accepted your ride.`, { bookingId: id })
    s.say(id, 'driver', `Hi po! Si ${card.name.split(' ')[0]} ito, papunta na ako.`)
    const start = startNear(r.pickup.point)
    drive(s, id, legRoute(s.town.pack, start, r.pickup.point).coords, where, () => {
      s.move(id, 'arrive', 'driver')
      s.notify('driver_arrived', 'Your driver is here', `${card.name} is at the pickup.`, { bookingId: id })
      s.later(id, PHONE.BOARD_AFTER_MS, () => {
        const boarded = s.move(id, 'board', 'driver')
        drive(s, id, routeOf(boarded), where, () => {
          const dropped = s.move(id, 'drop_off', 'driver')
          if (dropped.payment.method === 'cash') s.later(id, PHONE.CASH_AFTER_MS, () => s.move(id, 'confirm_paid', 'driver'))
          else if (dropped.payment.claimedAt) confirmGcashSoon(s, id)
        })
      })
    })
  })
}
