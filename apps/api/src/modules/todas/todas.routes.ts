// /v1/todas (public reads, president invites), /v1/admin/todas and /v1/admin/lines (admin edits).
import { DriverRefBody, LineBody, LinePatch, TodaBody, TodaPatch } from '@todago/contracts'
import type { AppDeps } from '../../deps.ts'
import { audit } from '../../lib/audit.ts'
import { fail } from '../../lib/errors.ts'
import type { Registry } from '../../lib/rules.ts'
import { objectId } from '../accounts/me.service.ts'
import { Toda, TodaLineModel, type LineDoc, type TodaDoc } from './toda.model.ts'
import * as svc from './todas.service.ts'

const isDuplicate = (err: unknown) => (err as { code?: number })?.code === 11000
const pointOf = (c: [number, number]) => ({ type: 'Point' as const, coordinates: c })

export function todaRoutes(r: Registry, deps: AppDeps): void {
  const admin = ['admin' as const]
  const done = async (actor: string, action: string, targetType: string, targetId: string, details: Record<string, unknown> = {}) => {
    await svc.bumpTodaPack()
    await audit(deps.now(), actor, action, targetType, targetId, details)
  }

  r.add({ method: 'get', path: '/v1/todas', rule: 'public', handler: async () => ({ items: (await Toda.find().sort({ name: 1 }).lean<TodaDoc[]>()).map((t) => svc.toTodaOut(t)) }) })
  // Registered before /:id so "pack" is never read as an id.
  r.add({ method: 'get', path: '/v1/todas/pack', rule: 'public', handler: () => svc.todaPack(deps.now()) })
  r.add({ method: 'get', path: '/v1/todas/:id', rule: 'public', handler: async ({ params }) => ({ toda: await svc.loadToda(objectId(params.id)) }) })

  r.add({
    method: 'post',
    path: '/v1/admin/todas',
    rule: admin,
    status: 201,
    body: TodaBody,
    handler: async ({ account, body }) => {
      try {
        const doc = await Toda.create({ ...body, terminal: pointOf(body.terminal) })
        await done(account!.id, 'toda.created', 'toda', String(doc._id), { name: body.name })
        return { toda: svc.toTodaOut(doc.toObject() as unknown as TodaDoc) }
      } catch (err) {
        if (isDuplicate(err)) fail(409, 'conflict', { reason: 'name_taken' })
        throw err
      }
    },
  })

  r.add({
    method: 'patch',
    path: '/v1/admin/todas/:id',
    rule: admin,
    body: TodaPatch,
    handler: async ({ account, params, body }) => {
      const id = objectId(params.id)
      const set = { ...body, ...(body.terminal ? { terminal: pointOf(body.terminal) } : {}) }
      try {
        const doc = await Toda.findByIdAndUpdate(id, { $set: set }, { new: true }).lean<TodaDoc>()
        if (!doc) fail(404, 'not_found')
        await done(account!.id, 'toda.updated', 'toda', String(id), { fields: Object.keys(body) })
        return { toda: svc.toTodaOut(doc) }
      } catch (err) {
        if (isDuplicate(err)) fail(409, 'conflict', { reason: 'name_taken' })
        throw err
      }
    },
  })

  r.add({
    method: 'post',
    path: '/v1/admin/todas/:id/lines',
    rule: admin,
    status: 201,
    body: LineBody,
    handler: async ({ account, params, body }) => {
      const todaId = objectId(params.id)
      if (!(await Toda.exists({ _id: todaId }))) fail(404, 'not_found')
      const doc = await TodaLineModel.create({
        todaId,
        name: body.name,
        path: { type: 'LineString', coordinates: body.path },
        stops: body.stops.map((s) => ({ name: s.name, point: pointOf(s.point) })),
        isMain: body.isMain,
      })
      if (body.isMain) await svc.demoteOtherMains(todaId, doc._id)
      await done(account!.id, 'line.created', 'line', String(doc._id), { todaId: String(todaId), name: body.name })
      return { line: svc.toLineOut(doc.toObject() as unknown as LineDoc) }
    },
  })

  r.add({
    method: 'patch',
    path: '/v1/admin/lines/:lineId',
    rule: admin,
    body: LinePatch,
    handler: async ({ account, params, body }) => {
      const id = objectId(params.lineId)
      const set: Record<string, unknown> = {}
      if (body.name !== undefined) set.name = body.name
      if (body.isMain !== undefined) set.isMain = body.isMain
      if (body.path) set.path = { type: 'LineString', coordinates: body.path }
      if (body.stops) set.stops = body.stops.map((s) => ({ name: s.name, point: pointOf(s.point) }))
      const doc = await TodaLineModel.findByIdAndUpdate(id, { $set: set }, { new: true }).lean<LineDoc>()
      if (!doc) fail(404, 'not_found')
      if (body.isMain) await svc.demoteOtherMains(doc.todaId, doc._id)
      await done(account!.id, 'line.updated', 'line', String(id), { fields: Object.keys(body) })
      return { line: svc.toLineOut(doc) }
    },
  })

  r.add({
    method: 'delete',
    path: '/v1/admin/lines/:lineId',
    rule: admin,
    handler: async ({ account, params }) => {
      const id = objectId(params.lineId)
      const doc = await TodaLineModel.findByIdAndDelete(id).lean<LineDoc>()
      if (!doc) fail(404, 'not_found')
      await done(account!.id, 'line.deleted', 'line', String(id), { todaId: String(doc.todaId), name: doc.name })
      return { ok: true }
    },
  })

  r.add({
    method: 'post',
    path: '/v1/admin/todas/:id/president',
    rule: admin,
    body: DriverRefBody,
    handler: async ({ account, params, body }) => {
      const id = objectId(params.id)
      if (!(await Toda.exists({ _id: id }))) fail(404, 'not_found')
      await svc.appointPresident(id, body.driverAccountId)
      await audit(deps.now(), account!.id, 'toda.president', 'toda', String(id), { driverAccountId: body.driverAccountId })
      return { ok: true }
    },
  })

  r.add({
    method: 'post',
    path: '/v1/todas/:id/invites',
    rule: ['president', 'admin'],
    status: 201,
    body: DriverRefBody,
    handler: async ({ account, params, body }) => {
      const out = await svc.invite(objectId(params.id), account!, body.driverAccountId)
      if (account!.roles.includes('admin') || account!.roles.includes('superAdmin'))
        await audit(deps.now(), account!.id, 'toda.invite', 'toda', out.todaId, { driverAccountId: body.driverAccountId })
      deps.realtime?.emitToAccount(body.driverAccountId, 'toda:invite', out)
      return { invite: out }
    },
  })

  r.add({ method: 'get', path: '/v1/me/invites', rule: ['driver'], handler: async ({ account }) => ({ items: await svc.myInvites(account!.id) }) })

  r.add({
    method: 'post',
    path: '/v1/me/invites/:inviteId/accept',
    rule: ['driver'],
    handler: ({ account, params }) => svc.acceptInvite(account!.id, objectId(params.inviteId)),
  })
}
