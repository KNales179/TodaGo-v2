// One method per API route the admin site uses (spec §12, §13, §15), typed with the contracts.
import type {
  AccountsOut,
  AdminRowOut,
  AppealOut,
  AuditOut,
  BookingEventOut,
  BookingOut,
  DemoOut,
  FareVersionOut,
  InviteOut,
  LineOut,
  LiveOut,
  MeOut,
  MfaOut,
  ReportOut,
  StatsOut,
  TodaOut,
  TokensOut,
} from '@todago/contracts'
import type { FareConfig, Schedule } from '@todago/core'
import type { Session } from './session.ts'

type Query = Record<string, string | number | undefined | null>

/** `?a=1&b=2` from the set values, or '' when none are set. */
export function qs(q: Query = {}): string {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

export type LoginOut = TokensOut | MfaOut
export interface DecisionIn {
  decision: 'approved' | 'rejected'
  note?: string
}
export type StatusIn = { status: 'active'; reason: string } | { status: 'banned'; reason: string } | { status: 'suspended'; reason: string; until: string }
export interface DocumentOut {
  purpose: string
  publicId: string
  at: string
  url: string
  expiresAt: string | null
}
export interface DriverReviewOut {
  accountId: string
  name: string
  phone: string
  plate: string
  licenseNo: string
}
export interface DiscountReviewOut {
  accountId: string
  name: string
  phone: string
  discount: { kind: string | null; validUntil: string | null }
}
export interface TodaIn {
  name: string
  terminal: [number, number]
  zoneRadiusM?: number
  barangay?: string
  active?: boolean
}
export interface LineIn {
  name: string
  path: [number, number][]
  stops: { name: string; point: [number, number] }[]
  isMain: boolean
}

export function createApi(s: Session) {
  const get = <T>(path: string) => s.request<T>('GET', path)
  const post = <T>(path: string, body: unknown = {}) => s.request<T>('POST', path, body)
  const patch = <T>(path: string, body: unknown) => s.request<T>('PATCH', path, body)
  const put = <T>(path: string, body: unknown) => s.request<T>('PUT', path, body)
  const del = <T>(path: string) => s.request<T>('DELETE', path)
  const id = encodeURIComponent

  return {
    health: () => s.request<{ ok: boolean }>('GET', '/health', undefined, { auth: false }),
    /** The demo logins; 404 when the server isn't in demo mode (spec §16). */
    demo: () => s.request<DemoOut>('GET', '/v1/demo', undefined, { auth: false }),
    login: (email: string, password: string) => s.request<LoginOut>('POST', '/v1/auth/login', { email, password }, { auth: false }),
    mfa: (mfaToken: string, code: string) => s.request<TokensOut>('POST', '/v1/auth/mfa', { mfaToken, code }, { auth: false }),
    logout: (refreshToken: string) => s.request<{ ok: true }>('POST', '/v1/auth/logout', { refreshToken }, { auth: false }),
    me: () => get<MeOut>('/v1/me'),

    stats: () => get<StatsOut>('/v1/admin/stats'),
    live: () => get<LiveOut>('/v1/admin/live'),

    accounts: (q: { q?: string; role?: string; status?: string; before?: string; todaId?: string } = {}) => get<AccountsOut>(`/v1/admin/accounts${qs(q)}`),
    setStatus: (accountId: string, body: StatusIn) => post<{ account: unknown }>(`/v1/admin/accounts/${id(accountId)}/status`, body),
    documents: (accountId: string) => get<{ items: DocumentOut[] }>(`/v1/admin/accounts/${id(accountId)}/documents`),

    driverReviews: () => get<{ items: DriverReviewOut[] }>('/v1/admin/reviews?type=drivers'),
    discountReviews: () => get<{ items: DiscountReviewOut[] }>('/v1/admin/reviews?type=discounts'),
    decideDriver: (accountId: string, body: DecisionIn) => post<{ ok: true }>(`/v1/admin/drivers/${id(accountId)}/verification`, body),
    decideDiscount: (accountId: string, body: DecisionIn) => post<{ ok: true }>(`/v1/admin/discounts/${id(accountId)}`, body),

    appeals: (q: { status?: string } = {}) => get<{ items: AppealOut[] }>(`/v1/admin/appeals${qs({ limit: 200, ...q })}`),
    decideAppeal: (appealId: string, body: DecisionIn) => post<{ appeal: AppealOut }>(`/v1/admin/appeals/${id(appealId)}/decision`, body),
    reports: (q: { status?: string } = {}) => get<{ items: ReportOut[] }>(`/v1/admin/reports${qs({ limit: 200, ...q })}`),
    patchReport: (reportId: string, body: { status: 'in_progress' | 'resolved' | 'dismissed'; note?: string }) => patch<{ report: ReportOut }>(`/v1/admin/reports/${id(reportId)}`, body),

    todas: () => get<{ items: TodaOut[] }>('/v1/todas'),
    toda: (todaId: string) => get<{ toda: TodaOut }>(`/v1/todas/${id(todaId)}`),
    createToda: (body: TodaIn) => post<{ toda: TodaOut }>('/v1/admin/todas', body),
    patchToda: (todaId: string, body: Partial<TodaIn>) => patch<{ toda: TodaOut }>(`/v1/admin/todas/${id(todaId)}`, body),
    addLine: (todaId: string, body: LineIn) => post<{ line: LineOut }>(`/v1/admin/todas/${id(todaId)}/lines`, body),
    patchLine: (lineId: string, body: Partial<LineIn>) => patch<{ line: LineOut }>(`/v1/admin/lines/${id(lineId)}`, body),
    deleteLine: (lineId: string) => del<{ ok: true }>(`/v1/admin/lines/${id(lineId)}`),
    setPresident: (todaId: string, driverAccountId: string) => post<{ ok: true }>(`/v1/admin/todas/${id(todaId)}/president`, { driverAccountId }),
    invite: (todaId: string, driverAccountId: string) => post<{ invite: InviteOut }>(`/v1/todas/${id(todaId)}/invites`, { driverAccountId }),

    schedule: () => get<{ schedule: Schedule | null }>('/v1/admin/schedule'),
    putSchedule: (schedule: Schedule) => put<{ schedule: Schedule }>('/v1/admin/schedule', schedule),

    fares: () => get<{ items: FareVersionOut[] }>('/v1/admin/fares'),
    postFares: (config: FareConfig) => post<{ fares: FareVersionOut }>('/v1/admin/fares', config),

    bookings: (q: { status?: string } = {}) => get<{ items: BookingOut[] }>(`/v1/admin/bookings${qs({ limit: 100, ...q })}`),
    bookingEvents: (bookingId: string) => get<{ items: BookingEventOut[] }>(`/v1/admin/bookings/${id(bookingId)}/events`),
    cancelBooking: (bookingId: string, reason: string) => post<{ booking: BookingOut }>(`/v1/admin/bookings/${id(bookingId)}/cancel`, { reason }),

    audit: (q: { before?: string; action?: string; actorId?: string; limit?: number } = {}) => get<{ items: AuditOut[] }>(`/v1/admin/audit${qs(q)}`),

    admins: () => get<{ items: AdminRowOut[] }>('/v1/admin/admins'),
    createAdmin: (body: { email: string; name: string; password: string }) => post<{ account: unknown }>('/v1/admin/admins', body),
    removeAdmin: (accountId: string) => del<{ ok: true }>(`/v1/admin/admins/${id(accountId)}`),
  }
}

export type Api = ReturnType<typeof createApi>
