// What the admin website reads (spec §15): dashboard counts, the live map, account search and the admin list.
import type { Role } from './common.ts'

export interface StatsOut {
  needsAction: { driverReviews: number; discountReviews: number; openReports: number; pendingAppeals: number }
  today: { rides: number; completed: number; cancelled: number; fareTotal: number }
  now: { driversOnline: number; activeRides: number }
}

export interface LiveDriverOut {
  accountId: string
  name: string
  plate: string
  trikeColor: string
  point: [number, number]
  capacityUsed: number
  capacityTotal: number
  lastSeenAt: string
}

export interface LiveRideOut {
  id: string
  status: string
  pickup: { point: [number, number]; label: string }
  dropoff: { point: [number, number]; label: string } | null
  driverAccountId: string | null
}

export interface LiveOut {
  drivers: LiveDriverOut[]
  rides: LiveRideOut[]
}

export type AccountStatus = 'active' | 'suspended' | 'banned'

export interface AccountRowOut {
  id: string
  email: string
  roles: Role[]
  status: AccountStatus
  statusReason: string | null
  suspendedUntil: string | null
  name: string | null
  phone: string | null
  createdAt: string
}

export interface AccountsOut {
  items: AccountRowOut[]
  nextBefore: string | null
}

export interface AdminRowOut {
  id: string
  email: string
  name: string | null
  roles: Role[]
  status: AccountStatus
  createdAt: string
}
