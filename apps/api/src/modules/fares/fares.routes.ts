// /v1/fares/current (public) and /v1/admin/fares (version history, new versions).
import { FareConfigSchema } from '@todago/contracts'
import type { AppDeps } from '../../deps.ts'
import { audit } from '../../lib/audit.ts'
import type { Registry } from '../../lib/rules.ts'
import { addFares, allFares, currentFares } from './fares.service.ts'

export function fareRoutes(r: Registry, deps: AppDeps): void {
  r.add({ method: 'get', path: '/v1/fares/current', rule: 'public', handler: () => currentFares(deps.now()) })

  r.add({ method: 'get', path: '/v1/admin/fares', rule: ['admin'], handler: async () => ({ items: await allFares() }) })

  r.add({
    method: 'post',
    path: '/v1/admin/fares',
    rule: ['admin'],
    status: 201,
    body: FareConfigSchema,
    handler: async ({ account, body }) => {
      const fares = await addFares(deps.now(), account!.id, body)
      await audit(deps.now(), account!.id, 'fares.created', 'fares', String(fares.version), { config: body })
      return { fares }
    },
  })
}
