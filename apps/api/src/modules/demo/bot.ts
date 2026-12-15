// The demo bot driver (spec §16): takes any ride nobody accepted within 20 s and drives it to the end, through the
// same accept, transitions and fixes a real driver uses. Demo mode only; one sweep step.
import { FINAL_STATUSES, haversineM, legRoute, type LngLat } from '@todago/core'
import { BOT, DEMO_SPEED_MS, pathLengthM, pointAlong } from '@todago/demo'
import type mongoose from 'mongoose'
import type { AppDeps } from '../../deps.ts'
import { ApiError } from '../../lib/errors.ts'
import { serverPack } from '../../lib/town-pack.ts'
import { Account } from '../accounts/account.model.ts'
import { DriverProfile } from '../accounts/profiles.model.ts'
import { Booking, type BookingDoc } from '../bookings/booking.model.ts'
import { transition } from '../bookings/transition.ts'
import { Message, toMessageOut, type MessageDoc } from '../chat/message.model.ts'
import { acceptRide } from '../dispatch/accept.ts'
import { DriverStateModel } from '../drivers/driver-state.model.ts'
import { ensureDriverState, hasActiveRides, recordFix, setOnline } from '../drivers/drivers.service.ts'
import { Toda } from '../todas/toda.model.ts'
import { BotRun, type BotRunDoc } from './bot-run.model.ts'

type Id = mongoose.Types.ObjectId
const north = (p: LngLat, m: number): LngLat => [p[0], p[1] + m / 110_600]

/** Parked sample drivers stay online at their terminal, so the live map is never empty. */
async function keepParked(deps: AppDeps): Promise<void> {
  const parked = await Account.find({ parked: true, status: 'active' }, { _id: 1 }).lean()
  if (parked.length) await DriverStateModel.updateMany({ driverId: { $in: parked.map((a) => a._id) } }, { online: true, lastSeenAt: deps.now() })
}

/** Where a bot comes from: the nearest sample terminal within 3 km of the pickup, else 400 m north of it. */
async function startFor(pickup: LngLat): Promise<LngLat> {
  const terminals = (await Toda.find({ active: true }, { terminal: 1 }).lean()).map((t) => t.terminal.coordinates as LngLat)
  const near = terminals.map((p) => ({ p, d: haversineM(...p, ...pickup) })).sort((a, b) => a.d - b.d)[0]
  return near && near.d <= BOT.TERMINAL_MAX_M ? near.p : north(pickup, BOT.START_M)
}

async function freeBots(): Promise<Id[]> {
  const busy = new Set((await BotRun.distinct('botId')).map(String))
  const bots = await Account.find({ bot: true, status: 'active' }, { _id: 1 }).sort({ _id: 1 }).lean()
  const free: Id[] = []
  for (const b of bots) if (!busy.has(String(b._id)) && !(await hasActiveRides(String(b._id)))) free.push(b._id)
  return free
}

async function greet(deps: AppDeps, b: BookingDoc, botId: Id): Promise<void> {
  const name = (await DriverProfile.findOne({ accountId: botId }, { name: 1 }).lean())?.name ?? 'your driver'
  const doc = (await Message.create({ bookingId: b._id, senderId: botId, senderKind: 'driver', text: `Hi! This is ${name.split(' ')[0]}, on my way to you.`, at: deps.now() })).toObject() as unknown as MessageDoc
  if (b.passengerId) deps.realtime?.emitToAccount(String(b.passengerId), 'chat:message', toMessageOut(doc))
}

async function takeWaiting(deps: AppDeps): Promise<number> {
  const now = deps.now()
  const waiting = await Booking.find({ status: 'requested', driverId: null, requestedAt: { $lte: new Date(now.getTime() - BOT.AFTER_MS) } })
    .sort({ requestedAt: 1 })
    .lean<BookingDoc[]>()
  if (!waiting.length) return 0
  const bots = await freeBots()
  let n = 0
  for (const b of waiting) {
    const botId = bots.shift()
    if (!botId) break
    const start = await startFor(b.pickup.point)
    await ensureDriverState(String(botId))
    await DriverStateModel.updateOne({ driverId: botId }, { online: true, lastSeenAt: now, location: { type: 'Point', coordinates: start } })
    await Booking.updateOne({ _id: b._id, status: 'requested' }, { $addToSet: { offeredTo: botId } })
    try {
      const taken = await acceptRide(deps, String(b._id), String(botId))
      const pack = serverPack(deps.config.packsDir)
      const path = pack ? legRoute(pack, start, b.pickup.point).coords : [start, b.pickup.point]
      await BotRun.create({ bookingId: b._id, botId, phase: 'to_pickup', path, phaseAt: now })
      await greet(deps, taken, botId)
      n += 1
    } catch (err) {
      // Someone accepted it first: this bot stays free for the next ride.
      if (!(err instanceof ApiError)) throw err
      bots.unshift(botId)
      await DriverStateModel.updateOne({ driverId: botId }, { online: false })
    }
  }
  return n
}

async function endRun(deps: AppDeps, run: BotRunDoc): Promise<void> {
  await BotRun.deleteOne({ _id: run._id })
  await setOnline(deps, String(run.botId), false).catch(() => undefined)
}

/** Moves the bot along its path; true once it has reached the end. */
async function drive(deps: AppDeps, run: BotRunDoc): Promise<boolean> {
  const travelled = (DEMO_SPEED_MS * (deps.now().getTime() - run.phaseAt.getTime())) / 1000
  await recordFix(deps, String(run.botId), { point: pointAlong(run.path, travelled), accuracyM: 5 })
  return travelled >= pathLengthM(run.path)
}

async function advance(deps: AppDeps, run: BotRunDoc): Promise<void> {
  const b = await Booking.findById(run.bookingId).lean<BookingDoc>()
  if (!b || FINAL_STATUSES.includes(b.status) || String(b.driverId) !== String(run.botId)) return endRun(deps, run)
  const now = deps.now()
  const since = now.getTime() - run.phaseAt.getTime()
  const actor = { kind: 'driver' as const, id: String(run.botId) }
  const next = (phase: BotRunDoc['phase'], path?: LngLat[]) => BotRun.updateOne({ _id: run._id }, { phase, phaseAt: now, ...(path ? { path } : {}) })
  try {
    if (run.phase === 'to_pickup' && (await drive(deps, run))) {
      await transition(deps, String(b._id), 'arrive', actor)
      await next('at_pickup')
    } else if (run.phase === 'at_pickup' && since >= BOT.BOARD_AFTER_MS) {
      await transition(deps, String(b._id), 'board', actor)
      await next('on_trip', b.route.length >= 2 ? b.route : [b.pickup.point, b.dropoff?.point ?? b.pickup.point])
    } else if (run.phase === 'on_trip' && (await drive(deps, run))) {
      await transition(deps, String(b._id), 'drop_off', actor)
      await next('paying')
    } else if (run.phase === 'paying') {
      const paid = b.payment.method === 'cash' ? since >= BOT.CASH_AFTER_MS : !!b.payment.claimedAt || since >= BOT.GCASH_GIVE_UP_MS
      if (paid) {
        await transition(deps, String(b._id), 'confirm_paid', actor)
        await endRun(deps, run)
      }
    }
  } catch (err) {
    // The ride moved under the bot (cancelled by the passenger or an admin): it stops here.
    if (!(err instanceof ApiError)) throw err
    await endRun(deps, run)
  }
}

export async function demoBot(deps: AppDeps): Promise<number> {
  if (!deps.config.demoMode) return 0
  await keepParked(deps)
  const taken = await takeWaiting(deps)
  const runs = await BotRun.find().lean<BotRunDoc[]>()
  for (const run of runs) await advance(deps, run)
  return taken + runs.length
}
