// What the admin website reads (spec §15): dashboard counts, the live map feed, and account search.
import type { AccountRowOut, AccountsOut, LiveOut, Role, StatsOut } from '@todago/contracts'
import { ROLES } from '@todago/contracts'
import mongoose from 'mongoose'
import { z } from 'zod'
import type { AppDeps } from '../../deps.ts'
import { escapeRegex } from '../../lib/audit.ts'
import type { Registry } from '../../lib/rules.ts'
import { Account, type AccountDoc } from '../accounts/account.model.ts'
import { DriverProfile, PassengerProfile } from '../accounts/profiles.model.ts'
import { ACTIVE_STATUSES, Booking } from '../bookings/booking.model.ts'
import { DriverStateModel, type DriverStateDoc } from '../drivers/driver-state.model.ts'
import { Appeal } from '../moderation/appeal.model.ts'
import { Report } from '../moderation/report.model.ts'

const DAY = 86_400_000
const LUCENA_OFFSET = 8 * 3_600_000
/** A driver counts as on the map when seen this recently. */
export const LIVE_WINDOW_MS = 2 * 60_000
const LIVE_CAP = 500
const PAGE = 50

/** Midnight of `now`'s Lucena calendar day (UTC+8), as a UTC instant. */
export function lucenaDayStart(now: Date): Date {
  return new Date(Math.floor((now.getTime() + LUCENA_OFFSET) / DAY) * DAY - LUCENA_OFFSET)
}

const AccountsQuery = z.object({
  q: z.string().trim().max(80).optional(),
  role: z.enum(ROLES).optional(),
  status: z.enum(['active', 'suspended', 'banned']).optional(),
  before: z.string().regex(/^[a-f0-9]{24}$/i, 'Not an id').optional(),
  /** Only drivers who belong to this TODA (the president picker). */
  todaId: z.string().regex(/^[a-f0-9]{24}$/i, 'Not an id').optional(),
})

interface Person {
  name: string
  phone: string
}

export function adminRoutes(r: Registry, deps: AppDeps): void {
  const admin = ['admin' as const]

  r.add({
    method: 'get',
    path: '/v1/admin/stats',
    rule: admin,
    handler: async (): Promise<StatsOut> => {
      const now = deps.now()
      const today = { requestedAt: { $gte: lucenaDayStart(now) } }
      const [driverReviews, discountReviews, openReports, pendingAppeals, rides, completed, cancelled, fares, driversOnline, activeRides] = await Promise.all([
        DriverProfile.countDocuments({ 'verification.status': 'pending' }),
        PassengerProfile.countDocuments({ 'discount.status': 'pending' }),
        Report.countDocuments({ status: { $in: ['open', 'in_progress'] } }),
        Appeal.countDocuments({ status: 'pending' }),
        Booking.countDocuments(today),
        Booking.countDocuments({ ...today, status: 'completed' }),
        Booking.countDocuments({ ...today, status: 'cancelled' }),
        Booking.aggregate<{ total: number }>([{ $match: { ...today, status: 'completed' } }, { $group: { _id: null, total: { $sum: { $ifNull: ['$fare.total', 0] } } } }]),
        DriverStateModel.countDocuments({ online: true, lastSeenAt: { $gte: new Date(now.getTime() - LIVE_WINDOW_MS) } }),
        Booking.countDocuments({ status: { $in: ACTIVE_STATUSES } }),
      ])
      return {
        needsAction: { driverReviews, discountReviews, openReports, pendingAppeals },
        today: { rides, completed, cancelled, fareTotal: fares[0]?.total ?? 0 },
        now: { driversOnline, activeRides },
      }
    },
  })

  r.add({
    method: 'get',
    path: '/v1/admin/live',
    rule: admin,
    handler: async (): Promise<LiveOut> => {
      const now = deps.now()
      const states = await DriverStateModel.find({
        online: true,
        lastSeenAt: { $gte: new Date(now.getTime() - LIVE_WINDOW_MS) },
        'location.coordinates': { $exists: true },
      })
        .sort({ lastSeenAt: -1 })
        .limit(LIVE_CAP)
        .lean<DriverStateDoc[]>()
      const profiles = await DriverProfile.find({ accountId: { $in: states.map((s) => s.driverId) } }).lean()
      const byId = new Map(profiles.map((p) => [String(p.accountId), p]))
      const drivers = states.flatMap((s) => {
        const p = byId.get(String(s.driverId))
        const c = s.location?.coordinates
        if (!p || !c) return []
        return [
          {
            accountId: String(s.driverId),
            name: p.name,
            plate: p.plate,
            trikeColor: p.trikeColor,
            point: [c[0]!, c[1]!] as [number, number],
            capacityUsed: s.capacityUsed,
            capacityTotal: s.capacityTotal,
            lastSeenAt: s.lastSeenAt!.toISOString(),
          },
        ]
      })
      const bookings = await Booking.find({ status: { $in: ACTIVE_STATUSES } })
        .sort({ _id: -1 })
        .limit(LIVE_CAP)
        .lean<{ _id: mongoose.Types.ObjectId; status: string; pickup: { point: number[]; label: string }; dropoff: { point: number[]; label: string } | null; driverId: mongoose.Types.ObjectId | null }[]>()
      const place = (p: { point: number[]; label: string }) => ({ point: [p.point[0]!, p.point[1]!] as [number, number], label: p.label })
      const rides = bookings.map((b) => ({
        id: String(b._id),
        status: b.status,
        pickup: place(b.pickup),
        dropoff: b.dropoff?.point?.length ? place(b.dropoff) : null,
        driverAccountId: b.driverId ? String(b.driverId) : null,
      }))
      return { drivers, rides }
    },
  })

  r.add({
    method: 'get',
    path: '/v1/admin/accounts',
    rule: admin,
    handler: async ({ req }): Promise<AccountsOut> => {
      const q = AccountsQuery.parse(req.query)
      const filter: Record<string, unknown> = {}
      if (q.role) filter.roles = q.role
      if (q.status) filter.status = q.status
      const ands: Record<string, unknown>[] = []
      if (q.before) ands.push({ _id: { $lt: new mongoose.Types.ObjectId(q.before) } })
      if (q.todaId) {
        const members = await DriverProfile.find({ todaId: new mongoose.Types.ObjectId(q.todaId) }, { accountId: 1 }).limit(1000).lean()
        ands.push({ _id: { $in: members.map((m) => m.accountId) } })
      }
      if (q.q) {
        const part = new RegExp(escapeRegex(q.q), 'i')
        const prefix = new RegExp(`^${escapeRegex(q.q.toLowerCase())}`)
        // Phones are stored as +63…; staff often type the local 09… form.
        const local = /^0\d{3,}$/.test(q.q) ? new RegExp(escapeRegex(`+63${q.q.slice(1)}`)) : null
        const people = { $or: [{ name: part }, { phone: part }, ...(local ? [{ phone: local }] : [])] }
        const [ps, ds] = await Promise.all([
          PassengerProfile.find(people, { accountId: 1 }).limit(1000).lean(),
          DriverProfile.find(people, { accountId: 1 }).limit(1000).lean(),
        ])
        ands.push({ $or: [{ email: prefix }, { displayName: part }, { _id: { $in: [...ps, ...ds].map((p) => p.accountId) } }] })
      }
      if (ands.length) filter.$and = ands
      const rows = await Account.find(filter).sort({ _id: -1 }).limit(PAGE + 1).lean<AccountDoc[]>()
      const page = rows.slice(0, PAGE)
      const ids = page.map((a) => a._id)
      const [ps, ds] = await Promise.all([PassengerProfile.find({ accountId: { $in: ids } }).lean(), DriverProfile.find({ accountId: { $in: ids } }).lean()])
      const people = new Map<string, Person>([...ps, ...ds].map((p) => [String(p.accountId), { name: p.name, phone: p.phone }]))
      const items: AccountRowOut[] = page.map((a) => ({
        id: String(a._id),
        email: a.email,
        roles: a.roles as Role[],
        status: a.status as AccountRowOut['status'],
        statusReason: a.statusReason ?? null,
        suspendedUntil: a.suspendedUntil ? a.suspendedUntil.toISOString() : null,
        name: people.get(String(a._id))?.name ?? a.displayName ?? null,
        phone: people.get(String(a._id))?.phone ?? null,
        createdAt: (a as unknown as { createdAt: Date }).createdAt.toISOString(),
      }))
      return { items, nextBefore: rows.length > PAGE ? items.at(-1)!.id : null }
    },
  })
}
