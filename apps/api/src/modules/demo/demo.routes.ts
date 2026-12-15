// GET /v1/demo (spec §16): the demo logins, in demo mode only.
import type { DemoOut } from '@todago/contracts'
import type { AppDeps } from '../../deps.ts'
import { fail } from '../../lib/errors.ts'
import type { Registry } from '../../lib/rules.ts'
import { DEMO_LOGINS } from './logins.ts'

export function demoRoutes(r: Registry, deps: AppDeps): void {
  r.add({
    method: 'get',
    path: '/v1/demo',
    rule: 'public',
    handler: (): DemoOut => {
      if (!deps.config.demoMode) fail(404, 'not_found')
      return { logins: DEMO_LOGINS }
    },
  })
}
