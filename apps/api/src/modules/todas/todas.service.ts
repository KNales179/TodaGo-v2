// TODA logic: output shapes, the offline TODA pack, presidents and invites (spec §12).
import type { InviteOut, LineOut, TodaOut } from '@todago/contracts'
import type { LngLat, TodaLine } from '@todago/core'
import mongoose from 'mongoose'
import { bump, getMeta, metaStamp } from '../../lib/meta.ts'
import { fail } from '../../lib/errors.ts'
import { Account } from '../accounts/account.model.ts'
import { DriverProfile } from '../accounts/profiles.model.ts'
import { currentFares } from '../fares/fares.service.ts'
import { currentSchedule } from '../schedule/schedule.model.ts'
import { Invite, Toda, TodaLineModel, type InviteDoc, type LineDoc, type TodaDoc } from './toda.model.ts'

export const TODA_PACK_KEY = 'todaPack'
export const bumpTodaPack = () => bump(TODA_PACK_KEY)

const ll = (c: number[]) => [c[0], c[1]] as [number, number]

export const toLineOut = (l: LineDoc): LineOut => ({
  id: String(l._id),
  todaId: String(l.todaId),
  name: l.name,
  path: l.path.coordinates.map(ll),
  stops: l.stops.map((s) => ({ name: s.name, point: ll(s.point.coordinates) })),
  isMain: l.isMain,
})

export const toTodaOut = (t: TodaDoc, lines?: LineDoc[]): TodaOut => ({
  id: String(t._id),
  name: t.name,
  terminal: ll(t.terminal.coordinates),
  zoneRadiusM: t.zoneRadiusM,
  barangay: t.barangay,
  active: t.active,
  ...(lines ? { lines: sortLines(lines).map(toLineOut) } : {}),
})

/** Main line first, then by creation, so core's "first line is the main line" holds. */
const sortLines = (lines: LineDoc[]) => [...lines].sort((a, b) => Number(b.isMain) - Number(a.isMain) || String(a._id).localeCompare(String(b._id)))

export async function loadToda(id: mongoose.Types.ObjectId): Promise<TodaOut> {
  const toda = await Toda.findById(id).lean<TodaDoc>()
  if (!toda) fail(404, 'not_found')
  return toTodaOut(toda, await TodaLineModel.find({ todaId: id }).lean<LineDoc[]>())
}

/** The same stop on two lines appears once in the pack. */
function uniquePoints(points: [number, number][]): [number, number][] {
  const seen = new Set<string>()
  return points.filter((p) => !seen.has(p.join(',')) && Boolean(seen.add(p.join(','))))
}

/** Everything the phone needs to match TODAs and price trips offline, in core's shapes. */
export async function todaPack(now: Date) {
  const [todas, lines, fares, version] = await Promise.all([
    Toda.find().sort({ name: 1 }).lean<TodaDoc[]>(),
    TodaLineModel.find().lean<LineDoc[]>(),
    currentFares(now),
    getMeta(TODA_PACK_KEY),
  ])
  const schedule = await currentSchedule()
  const byToda = new Map<string, LineDoc[]>()
  for (const l of lines) byToda.set(String(l.todaId), [...(byToda.get(String(l.todaId)) ?? []), l])
  const pack: TodaLine[] = todas.map((t) => {
    const own = sortLines(byToda.get(String(t._id)) ?? [])
    return {
      id: String(t._id),
      active: t.active,
      terminal: ll(t.terminal.coordinates),
      radiusMeters: t.zoneRadiusM,
      lines: own.map((l) => l.path.coordinates.map(ll) as LngLat[]),
      stops: uniquePoints(own.flatMap((l) => l.stops.map((s) => ll(s.point.coordinates)))),
    }
  })
  return { version, todas: pack, fares: fares.config, faresVersion: fares.version, schedule }
}

let linesCache: { stamp: string; todas: TodaLine[] } | null = null

/** The TODA pack's lines in core's shape, cached until the TODA pack version changes (read on every driver fix). */
export async function todaLines(): Promise<TodaLine[]> {
  const stamp = await metaStamp(TODA_PACK_KEY)
  if (linesCache?.stamp === stamp) return linesCache.todas
  const todas = (await todaPack(new Date())).todas
  linesCache = { stamp, todas }
  return todas
}

/** Only one main line per TODA: making a line main demotes the others. */
export async function demoteOtherMains(todaId: mongoose.Types.ObjectId, keepId: mongoose.Types.ObjectId): Promise<void> {
  await TodaLineModel.updateMany({ todaId, _id: { $ne: keepId }, isMain: true }, { isMain: false })
}

export async function appointPresident(todaId: mongoose.Types.ObjectId, driverAccountId: string): Promise<void> {
  const driver = await DriverProfile.findOne({ accountId: driverAccountId }).lean()
  if (!driver || String(driver.todaId) !== String(todaId)) fail(409, 'conflict', { reason: 'not_a_member' })
  const previous = await DriverProfile.find({ todaId, isPresident: true, accountId: { $ne: driver.accountId } }).lean()
  for (const p of previous) {
    await DriverProfile.updateOne({ _id: p._id }, { isPresident: false })
    await Account.updateOne({ _id: p.accountId }, { $pull: { roles: 'president' } })
  }
  await DriverProfile.updateOne({ _id: driver._id }, { isPresident: true })
  await Account.updateOne({ _id: driver.accountId }, { $addToSet: { roles: 'president' } })
}

export const toInviteOut = (i: InviteDoc, todaName: string): InviteOut => ({
  id: String(i._id),
  todaId: String(i.todaId),
  todaName,
  driverAccountId: String(i.driverAccountId),
  status: i.status as InviteOut['status'],
  createdAt: i.createdAt.toISOString(),
})

/** A president may invite only into their own TODA; an admin into any. */
export async function invite(todaId: mongoose.Types.ObjectId, caller: { id: string; roles: string[] }, driverAccountId: string): Promise<InviteOut> {
  const toda = await Toda.findById(todaId).lean<TodaDoc>()
  if (!toda) fail(404, 'not_found')
  const isAdmin = caller.roles.includes('admin') || caller.roles.includes('superAdmin')
  if (!isAdmin) {
    const own = await DriverProfile.findOne({ accountId: caller.id }).lean()
    if (!own?.isPresident || String(own.todaId) !== String(todaId)) fail(403, 'forbidden')
  }
  const target = await DriverProfile.findOne({ accountId: driverAccountId }).lean()
  if (!target) fail(404, 'not_found')
  if (target.todaId) fail(409, 'already_member')
  const existing = await Invite.findOne({ todaId, driverAccountId, status: 'pending' }).lean<InviteDoc>()
  if (existing) return toInviteOut(existing, toda.name)
  const made = await Invite.create({ todaId, driverAccountId, invitedBy: caller.id })
  return toInviteOut(made.toObject() as InviteDoc, toda.name)
}

export async function myInvites(accountId: string): Promise<InviteOut[]> {
  const rows = await Invite.find({ driverAccountId: accountId, status: 'pending' }).sort({ createdAt: -1 }).lean<InviteDoc[]>()
  const names = new Map((await Toda.find({ _id: { $in: rows.map((r) => r.todaId) } }).lean<TodaDoc[]>()).map((t) => [String(t._id), t.name]))
  return rows.map((r) => toInviteOut(r, names.get(String(r.todaId)) ?? ''))
}

/** Joins the TODA once: the profile update only happens while the driver has no TODA. */
export async function acceptInvite(accountId: string, inviteId: mongoose.Types.ObjectId): Promise<{ todaId: string }> {
  const inv = await Invite.findOne({ _id: inviteId, driverAccountId: accountId }).lean<InviteDoc>()
  if (!inv) fail(404, 'not_found')
  if (inv.status !== 'pending') fail(409, 'conflict')
  const joined = await DriverProfile.updateOne({ accountId, todaId: null }, { todaId: inv.todaId })
  if (!joined.modifiedCount) fail(409, 'conflict')
  await Invite.updateOne({ _id: inv._id }, { status: 'accepted' })
  await Invite.updateMany({ driverAccountId: accountId, status: 'pending' }, { status: 'cancelled' })
  return { todaId: String(inv.todaId) }
}
