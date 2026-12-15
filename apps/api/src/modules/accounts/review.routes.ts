// Admin reviews: driver verification, discount IDs, account status, and the audit log (spec §12).
import { DecisionBody, StatusBody } from '@todago/contracts'
import { z } from 'zod'
import type { AppDeps } from '../../deps.ts'
import { audit, recentAudit } from '../../lib/audit.ts'
import { fail } from '../../lib/errors.ts'
import type { Registry } from '../../lib/rules.ts'
import { revokeAll } from '../auth/auth.service.ts'
import { notify } from '../notifications/notify.ts'
import { Account, isAdmin, toAccountOut, type AccountDoc } from './account.model.ts'
import { withSuperAdminGuard } from './admins.service.ts'
import { objectId } from './me.service.ts'
import { assertNotDemoLogin } from '../demo/guard.ts'
import { DriverProfile, PassengerProfile } from './profiles.model.ts'

const ReviewQuery = z.object({ type: z.enum(['drivers', 'discounts']) })
const AuditQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  before: z.string().regex(/^[a-f0-9]{24}$/i, 'Not an id').optional(),
  action: z.string().trim().min(1).max(60).optional(),
  actorId: z.string().regex(/^[a-f0-9]{24}$/i, 'Not an id').optional(),
})

export function reviewRoutes(r: Registry, deps: AppDeps): void {
  const admin = ['admin' as const]

  r.add({
    method: 'get',
    path: '/v1/admin/reviews',
    rule: admin,
    handler: async ({ req }) => {
      const { type } = ReviewQuery.parse(req.query)
      const rows =
        type === 'drivers'
          ? await DriverProfile.find({ 'verification.status': 'pending' }).sort({ createdAt: 1 }).limit(200).lean()
          : await PassengerProfile.find({ 'discount.status': 'pending' }).sort({ updatedAt: 1 }).limit(200).lean()
      return {
        items: rows.map((p) => ({
          accountId: String(p.accountId),
          name: p.name,
          phone: p.phone,
          ...('plate' in p ? { plate: p.plate, licenseNo: p.licenseNo } : { discount: { kind: p.discount?.kind ?? null, validUntil: p.discount?.validUntil?.toISOString() ?? null } }),
        })),
      }
    },
  })

  r.add({
    method: 'post',
    path: '/v1/admin/drivers/:accountId/verification',
    rule: admin,
    body: DecisionBody,
    handler: async ({ account, params, body }) => {
      const id = objectId(params.accountId)
      await assertNotDemoLogin(id)
      const res = await DriverProfile.updateOne({ accountId: id }, { $set: { verification: { status: body.decision, reviewedBy: account!.id, note: body.note ?? null } } })
      if (!res.matchedCount) fail(404, 'not_found')
      await audit(deps.now(), account!.id, `driver.${body.decision}`, 'account', String(id), body.note ? { note: body.note } : {})
      await notify(deps, String(id), 'verification_decided', { decision: body.decision, ...(body.note ? { note: body.note } : {}) })
      return { ok: true }
    },
  })

  r.add({
    method: 'post',
    path: '/v1/admin/discounts/:accountId',
    rule: admin,
    body: DecisionBody,
    handler: async ({ account, params, body }) => {
      const id = objectId(params.accountId)
      const profile = await PassengerProfile.findOne({ accountId: id })
      if (!profile) fail(404, 'not_found')
      await assertNotDemoLogin(id)
      // Only a pending request can be decided, so two admins can't decide the same one differently.
      const res = await PassengerProfile.updateOne({ accountId: id, 'discount.status': 'pending' }, { $set: { 'discount.status': body.decision } })
      if (!res.modifiedCount) fail(409, 'conflict')
      await audit(deps.now(), account!.id, `discount.${body.decision}`, 'account', String(id), body.note ? { note: body.note } : {})
      await notify(deps, String(id), 'discount_decided', { decision: body.decision, ...(body.note ? { note: body.note } : {}) })
      return { ok: true }
    },
  })

  r.add({
    method: 'post',
    path: '/v1/admin/accounts/:accountId/status',
    rule: admin,
    body: StatusBody,
    handler: async ({ account, params, body }) => {
      const now = deps.now()
      const id = objectId(params.accountId)
      if (body.status === 'suspended' && body.until!.getTime() <= now.getTime())
        fail(400, 'validation_failed', { issues: [{ path: 'until', message: 'The end date must be in the future' }] })
      const target = await Account.findById(id).lean<AccountDoc>()
      if (!target) fail(404, 'not_found')
      await assertNotDemoLogin(id)
      // Nobody changes their own status; only a super admin changes another admin's.
      if (String(target._id) === account!.id) fail(403, 'forbidden')
      if (isAdmin(target.roles) && !account!.roles.includes('superAdmin')) fail(403, 'forbidden')
      // Banning or suspending a super admin must never leave none active (spec §15), here as on Admins → Remove.
      const updated = await withSuperAdminGuard(target, body.status, () =>
        Account.findByIdAndUpdate(
          id,
          { status: body.status, suspendedUntil: body.status === 'suspended' ? body.until : null, statusReason: body.status === 'active' ? null : body.reason },
          { new: true },
        ).lean<AccountDoc>(),
      )
      if (body.status !== 'active') {
        await revokeAll(deps, id)
        deps.realtime?.disconnectAccount(String(id))
      }
      await audit(now, account!.id, `account.${body.status}`, 'account', String(id), { reason: body.reason, ...(body.until ? { until: body.until.toISOString() } : {}) })
      return { account: toAccountOut(updated!) }
    },
  })

  r.add({ method: 'get', path: '/v1/admin/audit', rule: admin, handler: async ({ req }) => ({ items: await recentAudit(AuditQuery.parse(req.query)) }) })
}
