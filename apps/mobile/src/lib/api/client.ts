// The app's API: one typed method per route it uses (spec §13/§14). Types come from @todago/contracts.
import type { AccountOut, AppealOut, BookBody, BookingOut, DemoOut, DriverStateOut, EarningsOut, FareVersionOut, FixBody, InviteOut, MeOut, MessageOut, NotificationsOut, OfferOut, PatchMeBody, QuoteBody, QuoteOut, RegisterBody, SignOut, StopOut, SyncOut, TodaOut, TokensOut } from '@todago/contracts'
import type { Session } from './session.ts'

type Ok = { ok: true }
type MaybeDemo = { demoCode?: string }
export type ProgressEvent = 'arrive' | 'board' | 'drop_off' | 'confirm_paid'
export type UploadPurpose = 'id_photo' | 'selfie' | 'discount_id' | 'gcash_qr'

const q = (params: Record<string, string | undefined>) => {
  const s = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1])).toString()
  return s ? `?${s}` : ''
}
const id = (v: string) => encodeURIComponent(v)

export function createApi(s: Session) {
  const open = { auth: false }
  return {
    health: () => s.request<{ ok: boolean }>('GET', '/health', undefined, open),
    sync: () => s.request<SyncOut>('GET', '/v1/sync', undefined, open),
    todas: () => s.request<{ items: TodaOut[] }>('GET', '/v1/todas', undefined, open),
    fares: () => s.request<FareVersionOut>('GET', '/v1/fares/current', undefined, open),
    /** The demo logins; 404 when the server isn't in demo mode. */
    demo: () => s.request<DemoOut>('GET', '/v1/demo', undefined, open),

    // Accounts
    register: (b: RegisterBody) => s.request<{ account: AccountOut; codeSent: boolean } & MaybeDemo>('POST', '/v1/auth/register', b, open),
    login: (email: string, password: string) => s.request<TokensOut>('POST', '/v1/auth/login', { email, password }, open),
    verifyEmail: (email: string, code: string) => s.request<{ account: AccountOut }>('POST', '/v1/auth/verify-email', { email, code }, open),
    resendCode: (email: string) => s.request<Ok & MaybeDemo>('POST', '/v1/auth/resend-code', { email }, open),
    forgotPassword: (email: string) => s.request<Ok & MaybeDemo>('POST', '/v1/auth/forgot-password', { email }, open),
    verifyResetCode: (email: string, code: string) => s.request<{ resetToken: string }>('POST', '/v1/auth/verify-reset-code', { email, code }, open),
    resetPassword: (resetToken: string, password: string) => s.request<Ok>('POST', '/v1/auth/reset-password', { resetToken, password }, open),
    async logout() {
      const rt = s.current()?.refreshToken
      // Best effort: the server forgets the refresh token; the phone forgets everything either way.
      if (rt) await s.request<Ok>('POST', '/v1/auth/logout', { refreshToken: rt }, open).catch(() => undefined)
      await s.signOut()
    },
    appeal: (appealToken: string, text: string) => s.request<{ appeal: AppealOut }>('POST', '/v1/appeals', { appealToken, text }, open),
    appealStatus: (appealToken: string) => s.request<{ appeal: AppealOut | null }>('POST', '/v1/appeals/status', { appealToken }, open),

    // Me
    me: () => s.request<MeOut>('GET', '/v1/me'),
    patchMe: (b: PatchMeBody) => s.request<MeOut>('PATCH', '/v1/me', b),
    discount: (kind: 'senior' | 'pwd' | 'student', validUntil: string) => s.request<MeOut>('POST', '/v1/me/discount', { kind, validUntil }),
    payout: (gcashNumber: string) => s.request<Ok & MaybeDemo>('POST', '/v1/me/payout', { gcashNumber }),
    payoutConfirm: (code: string) => s.request<MeOut>('POST', '/v1/me/payout/confirm', { code }),
    invites: () => s.request<{ items: InviteOut[] }>('GET', '/v1/me/invites'),
    acceptInvite: (inviteId: string) => s.request<Ok>('POST', `/v1/me/invites/${id(inviteId)}/accept`),
    signUpload: (purpose: UploadPurpose) => s.request<SignOut>('POST', '/v1/uploads/sign', { purpose }),
    saveDocument: (purpose: UploadPurpose, publicId: string) => s.request<Ok>('POST', '/v1/me/documents', { purpose, publicId }),
    addPushToken: (token: string) => s.request<Ok>('POST', '/v1/me/push-tokens', { token }),
    removePushToken: (token: string) => s.request<Ok>('DELETE', '/v1/me/push-tokens', { token }),
    notifications: () => s.request<NotificationsOut>('GET', '/v1/notifications'),
    readNotifications: (ids?: string[]) => s.request<Ok>('POST', '/v1/notifications/read', ids ? { ids } : {}),

    // Passenger
    quote: (b: QuoteBody) => s.request<QuoteOut>('POST', '/v1/quotes', b),
    book: (b: BookBody) => s.request<{ booking: BookingOut }>('POST', '/v1/bookings', b),
    paid: (bookingId: string) => s.request<{ booking: BookingOut }>('POST', `/v1/bookings/${id(bookingId)}/paid`),
    rate: (bookingId: string, stars: number, comment?: string) => s.request<Ok>('POST', `/v1/bookings/${id(bookingId)}/rating`, { stars, comment }),
    report: (bookingId: string, kind: string, text?: string) => s.request<unknown>('POST', '/v1/reports', { bookingId, kind, text }),

    // Both sides
    active: () => s.request<{ items: BookingOut[] }>('GET', '/v1/bookings/active'),
    booking: (bookingId: string) => s.request<{ booking: BookingOut }>('GET', `/v1/bookings/${id(bookingId)}`),
    history: (before?: string) => s.request<{ items: BookingOut[]; next: string | null }>('GET', `/v1/bookings/history${q({ before })}`),
    cancel: (bookingId: string, reason: string) => s.request<{ booking: BookingOut }>('POST', `/v1/bookings/${id(bookingId)}/cancel`, { reason }),
    progress: (bookingId: string, event: ProgressEvent) => s.request<{ booking: BookingOut }>('POST', `/v1/bookings/${id(bookingId)}/progress`, { event }),
    messages: (bookingId: string, before?: string) =>
      s.request<{ items: MessageOut[]; next: string | null }>('GET', `/v1/bookings/${id(bookingId)}/messages${q({ before })}`),
    send: (bookingId: string, text: string) => s.request<{ message: MessageOut }>('POST', `/v1/bookings/${id(bookingId)}/messages`, { text }),

    // Driver
    driverState: () => s.request<{ state: DriverStateOut }>('GET', '/v1/driver/state'),
    setOnline: (online: boolean) => s.request<{ state: DriverStateOut }>('POST', '/v1/driver/online', { online }),
    fix: (b: FixBody) => s.request<unknown>('POST', '/v1/driver/location', b),
    offers: () => s.request<{ items: OfferOut[] }>('GET', '/v1/driver/offers'),
    accept: (bookingId: string) => s.request<{ booking: BookingOut }>('POST', `/v1/bookings/${id(bookingId)}/accept`),
    skip: (bookingId: string) => s.request<Ok>('POST', `/v1/bookings/${id(bookingId)}/skip`),
    stops: () => s.request<{ items: StopOut[] }>('GET', '/v1/driver/stops'),
    stopOrder: (stopIds: string[]) => s.request<Ok>('PUT', '/v1/driver/stops/order', { stopIds }),
    walkIn: (point: [number, number]) => s.request<{ booking: BookingOut }>('POST', '/v1/walkins', { point }),
    earnings: (from?: string, to?: string) => s.request<EarningsOut>('GET', `/v1/driver/earnings${q({ from, to })}`),
  }
}

export type Api = ReturnType<typeof createApi>
