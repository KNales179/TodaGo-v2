// The driver's demo routes (spec §16): filled in by the driver side.
import type { OfferOut } from '@todago/contracts'
import type { DemoServer } from './server.ts'
import type { DemoRide, Route } from './state.ts'

export interface DriverSide {
  online: boolean
  offers: Map<string, OfferOut>
  skipped: Set<string>
  stopOrder: string[]
  lastFixAt: number | null
}

export const driverRoutes: Route[] = []

/** After any cancel: the driver side frees seats and moves on. */
export function afterCancel(_s: DemoServer, _r: DemoRide): void {}
