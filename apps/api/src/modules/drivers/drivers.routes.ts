// /v1/driver: online state and GPS fixes (spec §13). Fixes also arrive on the socket (realtime/socket.ts).
import { FixBody, OnlineBody } from '@todago/contracts'
import type { AppDeps } from '../../deps.ts'
import type { Registry } from '../../lib/rules.ts'
import { toDriverStateOut } from './driver-state.model.ts'
import { ensureDriverState, recordFix, setOnline } from './drivers.service.ts'

export function driverRoutes(r: Registry, deps: AppDeps): void {
  const driver = ['driver' as const]

  r.add({ method: 'get', path: '/v1/driver/state', rule: driver, handler: async ({ account }) => ({ state: toDriverStateOut(await ensureDriverState(account!.id)) }) })

  r.add({
    method: 'post',
    path: '/v1/driver/online',
    rule: driver,
    body: OnlineBody,
    handler: async ({ account, body }) => ({ state: toDriverStateOut(await setOnline(deps, account!.id, body.online)) }),
  })

  r.add({ method: 'post', path: '/v1/driver/location', rule: driver, body: FixBody, handler: ({ account, body }) => recordFix(deps, account!.id, body) })
}
