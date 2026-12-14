import type { MeOut } from '@todago/contracts'
import { describe, expect, it } from 'vitest'
import { cooldownLeft, homeFor, restrictionFrom } from '../src/features/auth/auth.logic.ts'
import { ApiFailure } from '../src/lib/api/http.ts'

const me = (roles: string[], emailVerified = true) => ({ account: { id: 'a', email: 'x@x.ph', roles, status: 'active', suspendedUntil: null, emailVerified, displayName: 'X' } }) as unknown as MeOut

describe('homeFor', () => {
  it('sends each account to its side of the app', () => {
    expect(homeFor(null)).toBe('/welcome')
    expect(homeFor(me(['passenger']))).toBe('/passenger')
    expect(homeFor(me(['driver']))).toBe('/driver')
    expect(homeFor(me(['driver', 'president']))).toBe('/driver')
    expect(homeFor(me(['passenger'], false))).toBe('/verify')
  })

  it('an admin-only account has no side in the phone app', () => {
    expect(homeFor(me(['admin']))).toBe('/welcome')
  })
})

describe('restrictionFrom', () => {
  it('reads the reason, the end date and the appeal token from a refused login', () => {
    const banned = new ApiFailure(403, 'account_banned', { reason: 'Fare overcharging', appealToken: 'tok' })
    expect(restrictionFrom(banned)).toEqual({ kind: 'banned', reason: 'Fare overcharging', until: null, appealToken: 'tok' })
    const sus = new ApiFailure(403, 'account_suspended', { until: '2026-12-20T00:00:00.000Z', reason: null, appealToken: 't2' })
    expect(restrictionFrom(sus)).toEqual({ kind: 'suspended', reason: null, until: '2026-12-20T00:00:00.000Z', appealToken: 't2' })
  })

  it('anything else, or a restriction with no appeal token (admins), is not a restriction', () => {
    expect(restrictionFrom(new ApiFailure(401, 'bad_credentials'))).toBeNull()
    expect(restrictionFrom(new ApiFailure(403, 'account_banned', {}))).toBeNull()
    expect(restrictionFrom(new Error('x'))).toBeNull()
  })
})

describe('cooldownLeft', () => {
  it('counts the 60 s resend wait down to 0, in whole seconds', () => {
    expect(cooldownLeft(1000, 1000)).toBe(60)
    expect(cooldownLeft(1000, 1000 + 59_001)).toBe(1)
    expect(cooldownLeft(1000, 1000 + 60_000)).toBe(0)
    expect(cooldownLeft(null, 5)).toBe(0)
  })
})

describe('fieldErrors', () => {
  it("maps the server's validation issues and the phone's Zod issues to one message per field", async () => {
    const { fieldErrors } = await import('../src/features/auth/auth.logic.ts')
    const server = new ApiFailure(400, 'validation_failed', { issues: [{ path: 'phone', message: 'Use 09XXXXXXXXX' }, { path: 'phone', message: 'second' }, { path: 'email', message: 'Bad email' }] })
    expect(fieldErrors(server)).toEqual({ phone: 'Use 09XXXXXXXXX', email: 'Bad email' })
    const { RegisterBody } = await import('@todago/contracts')
    const local = RegisterBody.safeParse({ role: 'passenger', email: 'nope', password: 'short', name: 'Ana Cruz', phone: '09171234567' })
    expect(Object.keys(fieldErrors(local.error!)).sort()).toEqual(['email', 'password'])
    expect(fieldErrors(new ApiFailure(409, 'email_taken'))).toEqual({})
  })
})
