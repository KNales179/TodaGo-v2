// Appeals (spec §13): a restricted account reaches these with the appeal token from its refused login.
import { AppealBody, AppealDecisionBody, AppealTokenBody } from '@todago/contracts'
import { z } from 'zod'
import type { AppDeps } from '../../deps.ts'
import { audit } from '../../lib/audit.ts'
import { fail } from '../../lib/errors.ts'
import type { Registry } from '../../lib/rules.ts'
import { verifyAppeal } from '../../lib/tokens.ts'
import { Account, isAdmin, type AccountDoc } from '../accounts/account.model.ts'
import { objectId } from '../accounts/me.service.ts'
import { notify } from '../notifications/notify.ts'
import { Appeal, toAppealOut, type AppealDoc } from './appeal.model.ts'

const ListQuery = z.object({ status: z.enum(['pending', 'approved', 'rejected']).optional(), limit: z.coerce.number().int().min(1).max(200).default(50) })

async function appellant(deps: AppDeps, token: string): Promise<AccountDoc> {
  const sub = await verifyAppeal(deps.config, token, deps.now())
  const account = sub ? await Account.findById(sub).lean<AccountDoc>() : null
  if (!account) fail(401, 'unauthenticated')
  if (isAdmin(account.roles)) fail(403, 'forbidden')
  return account
}

const restricted = (a: AccountDoc, now: Date) =>
  a.status === 'banned' || (a.status === 'suspended' && (!a.suspendedUntil || a.suspendedUntil.getTime() > now.getTime()))

export function appealRoutes(r: Registry, deps: AppDeps): void {
  r.add({
    method: 'post',
    path: '/v1/appeals',
    rule: 'public',
    status: 201,
    body: AppealBody,
    handler: async ({ body }) => {
      const now = deps.now()
      const account = await appellant(deps, body.appealToken)
      if (!restricted(account, now)) fail(409, 'not_restricted')
      try {
        const doc = await Appeal.create({
          accountId: account._id,
          role: account.roles.includes('driver') ? 'driver' : 'passenger',
          type: account.status === 'banned' ? 'ban' : 'suspend',
          restrictionReason: account.statusReason ?? null,
          text: body.text,
          at: now,
        })
        return { appeal: toAppealOut(doc.toObject() as unknown as AppealDoc) }
      } catch (err) {
        if ((err as { code?: number }).code === 11000) fail(409, 'appeal_pending')
        throw err
      }
    },
  })

  r.add({
    method: 'post',
    path: '/v1/appeals/status',
    rule: 'public',
    body: AppealTokenBody,
    handler: async ({ body }) => {
      const account = await appellant(deps, body.appealToken)
      const latest = await Appeal.findOne({ accountId: account._id }).sort({ at: -1, _id: -1 }).lean<AppealDoc>()
      return { appeal: latest ? toAppealOut(latest) : null }
    },
  })

  r.add({
    method: 'get',
    path: '/v1/admin/appeals',
    rule: ['admin'],
    handler: async ({ req }) => {
      const q = ListQuery.parse(req.query)
      const rows = await Appeal.find(q.status ? { status: q.status } : {}).sort({ at: -1, _id: -1 }).limit(q.limit).lean<AppealDoc[]>()
      return { items: rows.map(toAppealOut) }
    },
  })

  r.add({
    method: 'post',
    path: '/v1/admin/appeals/:id/decision',
    rule: ['admin'],
    body: AppealDecisionBody,
    handler: async ({ account, params, body }) => {
      const now = deps.now()
      // Only a pending appeal can be decided, so two admins can't decide it differently.
      const doc = await Appeal.findOneAndUpdate(
        { _id: objectId(params.id!), status: 'pending' },
        { status: body.decision, decidedBy: account!.id, note: body.note ?? null, decidedAt: now },
        { new: true },
      ).lean<AppealDoc>()
      if (!doc) {
        if (await Appeal.exists({ _id: params.id })) fail(409, 'conflict')
        fail(404, 'not_found')
      }
      if (body.decision === 'approved') await Account.updateOne({ _id: doc.accountId }, { status: 'active', suspendedUntil: null, statusReason: null })
      await audit(now, account!.id, `appeal.${body.decision}`, 'appeal', String(doc._id), { accountId: String(doc.accountId), ...(body.note ? { note: body.note } : {}) })
      await notify(deps, String(doc.accountId), 'appeal_decided', { appealId: String(doc._id), decision: body.decision })
      return { appeal: toAppealOut(doc) }
    },
  })
}
