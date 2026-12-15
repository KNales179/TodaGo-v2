// /v1/me: one's own account. Works before the email is verified, so people can finish signing up.
import { DiscountBody, PatchMeBody, ROLES } from '@todago/contracts'
import type { AppDeps } from '../../deps.ts'
import { fail } from '../../lib/errors.ts'
import type { Registry } from '../../lib/rules.ts'
import { assertNotDemoLogin } from '../demo/guard.ts'
import { PassengerProfile } from './profiles.model.ts'
import { loadMe, patchMe } from './me.service.ts'

export function meRoutes(r: Registry, deps: AppDeps): void {
  const everyone = [...ROLES]

  r.add({ method: 'get', path: '/v1/me', rule: everyone, allowUnverified: true, handler: ({ account }) => loadMe(account!.id) })

  r.add({ method: 'patch', path: '/v1/me', rule: everyone, allowUnverified: true, body: PatchMeBody, handler: ({ account, body }) => patchMe(account!.id, body) })

  r.add({
    method: 'post',
    path: '/v1/me/discount',
    rule: ['passenger'],
    body: DiscountBody,
    handler: async ({ account, body }) => {
      // The shared demo passenger's approved discount can't be sent back to review by a visitor.
      await assertNotDemoLogin(account!.id)
      if (body.validUntil.getTime() <= deps.now().getTime())
        fail(400, 'validation_failed', { issues: [{ path: 'validUntil', message: 'The ID must still be valid' }] })
      // The ID photo upload arrives with Cloudinary in stage 3; until then the request carries kind and expiry.
      await PassengerProfile.updateOne({ accountId: account!.id }, { $set: { discount: { kind: body.kind, status: 'pending', validUntil: body.validUntil } } })
      return loadMe(account!.id)
    },
  })
}
