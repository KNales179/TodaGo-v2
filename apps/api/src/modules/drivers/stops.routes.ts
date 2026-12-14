// /v1/driver/stops: the driver's stop list and their own order (spec §13).
import { StopOrderBody } from '@todago/contracts'
import type { LngLat } from '@todago/core'
import type { AppDeps } from '../../deps.ts'
import type { Registry } from '../../lib/rules.ts'
import { listStops } from '../bookings/stops.ts'
import { DriverStateModel } from './driver-state.model.ts'
import { ensureDriverState } from './drivers.service.ts'

export function stopRoutes(r: Registry, _deps: AppDeps): void {
  const driver = ['driver' as const]

  r.add({
    method: 'get',
    path: '/v1/driver/stops',
    rule: driver,
    handler: async ({ account }) => {
      const state = await ensureDriverState(account!.id)
      const c = state.location?.coordinates
      return { items: await listStops(account!.id, c ? ([c[0], c[1]] as LngLat) : null) }
    },
  })

  r.add({
    method: 'put',
    path: '/v1/driver/stops/order',
    rule: driver,
    body: StopOrderBody,
    handler: async ({ account, body }) => {
      await ensureDriverState(account!.id)
      await DriverStateModel.updateOne({ driverId: account!.id }, { stopOrder: body.stopIds })
      return { ok: true }
    },
  })
}
