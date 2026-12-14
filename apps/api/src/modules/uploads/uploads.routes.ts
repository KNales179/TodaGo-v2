// Uploads (spec §13): sign an upload into the caller's own folder, save the reference, and let admins view it.
import { DocumentBody, SignBody, type SignOut, UPLOAD_PURPOSES } from '@todago/contracts'
import { randomBytes } from 'node:crypto'
import type { AppDeps } from '../../deps.ts'
import { fail } from '../../lib/errors.ts'
import type { Registry } from '../../lib/rules.ts'
import { Account } from '../accounts/account.model.ts'
import { objectId } from '../accounts/me.service.ts'
import { publicUrl, signedDeliveryUrl, signParams } from './cloudinary.ts'

type Purpose = (typeof UPLOAD_PURPOSES)[number]
const isPrivate = (p: Purpose) => p !== 'gcash_qr'
const folderOf = (purpose: Purpose, accountId: string) => `todago/${purpose}/${accountId}`

export function uploadRoutes(r: Registry, deps: AppDeps): void {
  const people = ['passenger' as const, 'driver' as const]
  const cloud = () => deps.config.cloudinary ?? fail(503, 'uploads_disabled')

  r.add({
    method: 'post',
    path: '/v1/uploads/sign',
    rule: people,
    allowUnverified: true,
    body: SignBody,
    handler: ({ account, body }): SignOut => {
      const c = cloud()
      const folder = folderOf(body.purpose, account!.id)
      const publicId = randomBytes(12).toString('hex')
      const timestamp = Math.floor(deps.now().getTime() / 1000)
      const type = isPrivate(body.purpose) ? 'authenticated' : 'upload'
      const signature = signParams({ folder, public_id: publicId, timestamp, type }, c.apiSecret)
      return { cloudName: c.cloudName, apiKey: c.apiKey, timestamp, signature, folder, publicId, type }
    },
  })

  r.add({
    method: 'post',
    path: '/v1/me/documents',
    rule: people,
    allowUnverified: true,
    body: DocumentBody,
    handler: async ({ account, body }) => {
      // Only a plain id inside the caller's own folder for this purpose.
      const prefix = `${folderOf(body.purpose, account!.id)}/`
      if (!body.publicId.startsWith(prefix) || !/^[A-Za-z0-9_-]+$/.test(body.publicId.slice(prefix.length))) fail(400, 'bad_upload')
      await Account.updateOne({ _id: account!.id }, { $pull: { documents: { purpose: body.purpose } } })
      await Account.updateOne({ _id: account!.id }, { $push: { documents: { purpose: body.purpose, publicId: body.publicId, at: deps.now() } } })
      return { ok: true }
    },
  })

  r.add({
    method: 'get',
    path: '/v1/admin/accounts/:id/documents',
    rule: ['admin'],
    handler: async ({ params }) => {
      const c = cloud()
      const acc = await Account.findById(objectId(params.id!), { documents: 1 }).lean<{ documents?: { purpose: Purpose; publicId: string; at: Date }[] }>()
      if (!acc) fail(404, 'not_found')
      return {
        items: (acc.documents ?? []).map((d) => ({
          purpose: d.purpose,
          publicId: d.publicId,
          at: d.at.toISOString(),
          ...(isPrivate(d.purpose) ? signedDeliveryUrl(c, d.publicId, deps.now()) : { url: publicUrl(c, d.publicId), expiresAt: null }),
        })),
      }
    },
  })
}
