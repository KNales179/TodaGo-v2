// /v1/reports (a ride's passenger or driver) and /v1/admin/reports (spec §13).
import { REPORT_STATUSES, ReportBody, ReportPatch } from '@todago/contracts'
import { z } from 'zod'
import type { AppDeps } from '../../deps.ts'
import { audit } from '../../lib/audit.ts'
import { fail } from '../../lib/errors.ts'
import type { Registry } from '../../lib/rules.ts'
import { objectId } from '../accounts/me.service.ts'
import { viewerOf } from '../bookings/bookings.service.ts'
import { loadOwned } from '../bookings/transition.ts'
import { notify } from '../notifications/notify.ts'
import { Report, toReportOut, type ReportDoc } from './report.model.ts'

const ListQuery = z.object({ status: z.enum(REPORT_STATUSES).optional(), limit: z.coerce.number().int().min(1).max(200).default(50) })

export function reportRoutes(r: Registry, deps: AppDeps): void {
  r.add({
    method: 'post',
    path: '/v1/reports',
    rule: ['passenger', 'driver'],
    status: 201,
    body: ReportBody,
    handler: async ({ account, body }) => {
      const kind = viewerOf(account!.roles) as 'passenger' | 'driver'
      const b = await loadOwned(body.bookingId, { kind, id: account!.id })
      const against = kind === 'passenger' ? b.driverId : b.passengerId
      try {
        const doc = await Report.create({ bookingId: b._id, reporterId: account!.id, reporterKind: kind, againstId: against, kind: body.kind, text: body.text ?? null, at: deps.now() })
        return { report: toReportOut(doc.toObject() as unknown as ReportDoc) }
      } catch (err) {
        if ((err as { code?: number }).code === 11000) fail(409, 'already_reported')
        throw err
      }
    },
  })

  r.add({
    method: 'get',
    path: '/v1/admin/reports',
    rule: ['admin'],
    handler: async ({ req }) => {
      const q = ListQuery.parse(req.query)
      const rows = await Report.find(q.status ? { status: q.status } : {}).sort({ at: -1, _id: -1 }).limit(q.limit).lean<ReportDoc[]>()
      return { items: rows.map(toReportOut) }
    },
  })

  r.add({
    method: 'patch',
    path: '/v1/admin/reports/:id',
    rule: ['admin'],
    body: ReportPatch,
    handler: async ({ account, params, body }) => {
      const now = deps.now()
      const closing = body.status !== 'in_progress'
      const doc = await Report.findOneAndUpdate(
        { _id: objectId(params.id!) },
        { status: body.status, ...(body.note !== undefined ? { note: body.note } : {}), closedAt: closing ? now : null },
        { new: true },
      ).lean<ReportDoc>()
      if (!doc) fail(404, 'not_found')
      await audit(now, account!.id, `report.${body.status}`, 'report', String(doc._id), body.note ? { note: body.note } : {})
      if (closing) await notify(deps, String(doc.reporterId), 'report_closed', { reportId: String(doc._id), status: body.status })
      return { report: toReportOut(doc) }
    },
  })
}
