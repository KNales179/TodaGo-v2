// /v1/admin/schedule: read and replace the trike colour-day schedule (spec §13). It ships in the TODA pack.
import { ScheduleBody } from '@todago/contracts'
import type { AppDeps } from '../../deps.ts'
import { audit } from '../../lib/audit.ts'
import type { Registry } from '../../lib/rules.ts'
import { bumpTodaPack } from '../todas/todas.service.ts'
import { currentSchedule, saveSchedule } from './schedule.model.ts'

export function scheduleRoutes(r: Registry, deps: AppDeps): void {
  r.add({ method: 'get', path: '/v1/admin/schedule', rule: ['admin'], handler: async () => ({ schedule: await currentSchedule() }) })

  r.add({
    method: 'put',
    path: '/v1/admin/schedule',
    rule: ['admin'],
    body: ScheduleBody,
    handler: async ({ account, body }) => {
      await saveSchedule(body)
      await bumpTodaPack()
      await audit(deps.now(), account!.id, 'schedule.updated', 'schedule', 'global', { schedule: body })
      return { schedule: await currentSchedule() }
    },
  })
}
