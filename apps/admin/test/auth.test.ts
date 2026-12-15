import { describe, expect, it } from 'vitest'
import { groupSecret, isStaff, isSuper, loginStep } from '../src/lib/auth.logic.ts'
import { OFFLINE_AFTER_MS, WAKING_AFTER_MS, wakeStep } from '../src/lib/intro.logic.ts'
import { resolveMode } from '../src/lib/theme.ts'

describe('sign-in logic', () => {
  it('reads the login answer', () => {
    expect(loginStep({ mfa: 'verify', mfaToken: 't' })).toBe('verify')
    expect(loginStep({ mfa: 'setup', mfaToken: 't', secret: 'S', otpauthUrl: 'otpauth://x' })).toBe('setup')
    // A passenger's correct password answers with tokens: not staff.
    expect(loginStep({ accessToken: 'a', refreshToken: 'r', account: { roles: ['passenger'] } } as never)).toBe('not_staff')
  })
  it('knows staff and super admins', () => {
    expect(isStaff(['admin'])).toBe(true)
    expect(isStaff(['superAdmin'])).toBe(true)
    expect(isStaff(['driver', 'president'])).toBe(false)
    expect(isSuper(['admin'])).toBe(false)
    expect(isSuper(['superAdmin'])).toBe(true)
  })
  it('groups the secret in fours', () => expect(groupSecret('JBSWY3DPEHPK3PXPJBSW')).toBe('JBSW Y3DP EHPK 3PXP JBSW'))
})

describe('intro and wake-up', () => {
  const s = { startedAt: 0, answeredAt: null as number | null, introDoneAt: null as number | null }
  it('plays, floats, says waking after 3 s, opens when the server answers, and goes offline at 60 s', () => {
    expect(wakeStep(s, 100)).toBe('intro')
    expect(wakeStep({ ...s, introDoneAt: 1800 }, 1800 + WAKING_AFTER_MS - 1)).toBe('idle')
    expect(wakeStep({ ...s, introDoneAt: 1800 }, 1800 + WAKING_AFTER_MS)).toBe('idle_waking')
    expect(wakeStep({ ...s, introDoneAt: 1800, answeredAt: 500 }, 1800)).toBe('done')
    expect(wakeStep({ ...s, introDoneAt: 1800 }, OFFLINE_AFTER_MS)).toBe('offline')
  })
})

describe('theme', () => {
  it('follows the system unless chosen', () => {
    expect(resolveMode('system', true)).toBe('dark')
    expect(resolveMode('system', false)).toBe('light')
    expect(resolveMode('light', true)).toBe('light')
    expect(resolveMode('dark', false)).toBe('dark')
  })
})
