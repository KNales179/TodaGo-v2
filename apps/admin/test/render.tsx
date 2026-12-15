// Renders a page or the whole site with a fake API and a signed-in admin.
import type { MeOut, Role } from '@todago/contracts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { vi } from 'vitest'
import { ApiContext, AuthContext, type AuthState } from '../src/app/context.tsx'
import { SiteRoutes } from '../src/app/router.tsx'
import type { Api } from '../src/lib/api/client.ts'
import { ApiFailure } from '../src/lib/api/http.ts'

export const ME_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa'

export function meWith(roles: Role[]): MeOut {
  return { account: { id: ME_ID, email: 'me@todago.ph', roles, status: 'active', suspendedUntil: null, emailVerified: true, displayName: 'Me Admin' } }
}

/** Every API method as a vi.fn; lists answer empty, the dashboard answers zeros. Override what a test needs. */
export function fakeApi(over: Partial<Record<keyof Api, unknown>> = {}): Api {
  const empty = { items: [] }
  const base: Record<string, unknown> = {
    health: async () => ({ ok: true }),
    me: async () => meWith(['admin']),
    stats: async () => ({ needsAction: { driverReviews: 0, discountReviews: 0, openReports: 0, pendingAppeals: 0 }, today: { rides: 0, completed: 0, cancelled: 0, fareTotal: 0 }, now: { driversOnline: 0, activeRides: 0 } }),
    live: async () => ({ drivers: [], rides: [] }),
    accounts: async () => ({ items: [], nextBefore: null }),
    schedule: async () => ({ schedule: null }),
    logout: async () => ({ ok: true }),
    // Not in demo mode unless a test says so.
    demo: async () => {
      throw new ApiFailure(404, 'not_found')
    },
  }
  const names = [
    'login', 'mfa', 'setStatus', 'documents', 'driverReviews', 'discountReviews', 'decideDriver', 'decideDiscount', 'appeals', 'decideAppeal', 'reports',
    'patchReport', 'todas', 'toda', 'createToda', 'patchToda', 'addLine', 'patchLine', 'deleteLine', 'setPresident', 'invite', 'putSchedule', 'fares',
    'postFares', 'bookings', 'bookingEvents', 'cancelBooking', 'audit', 'admins', 'createAdmin', 'removeAdmin',
  ]
  const api: Record<string, unknown> = {}
  for (const n of names) api[n] = vi.fn(async () => (n.startsWith('decide') || n.startsWith('remove') || n.startsWith('delete') || n === 'setPresident' ? { ok: true } : empty))
  for (const [k, v] of Object.entries(base)) api[k] = vi.fn(v as () => unknown)
  for (const [k, v] of Object.entries(over)) api[k] = typeof v === 'function' && !('mock' in v) ? vi.fn(v as () => unknown) : v
  return api as unknown as Api
}

export function renderSite(opts: { api?: Api; path?: string; roles?: Role[]; auth?: Partial<AuthState>; children?: ReactNode } = {}) {
  const api = opts.api ?? fakeApi()
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } })
  const auth: AuthState = { status: 'in', me: meWith(opts.roles ?? ['admin']), signIn: vi.fn(async () => {}), signOut: vi.fn(async () => {}), offline: false, ...opts.auth }
  const utils = render(
    <QueryClientProvider client={qc}>
      <ApiContext.Provider value={api}>
        <AuthContext.Provider value={auth}>
          <MemoryRouter initialEntries={[opts.path ?? '/']}>{opts.children ?? <SiteRoutes />}</MemoryRouter>
        </AuthContext.Provider>
      </ApiContext.Provider>
    </QueryClientProvider>,
  )
  return { ...utils, api, auth, qc }
}
