import { describe, expect, it } from 'vitest'
import { hashEmailCode, newEmailCode } from '../../src/lib/codes.ts'
import { hashPassword, verifyPassword } from '../../src/lib/password.ts'
import { newOpaqueToken, sha256, signAccess, signMfa, verifyAccess, verifyMfa } from '../../src/lib/tokens.ts'
import { newTotpSecret, otpauthUrl, totpCode, verifyTotp } from '../../src/lib/totp.ts'
import { TEST_CONFIG as cfg } from '../helpers/deps.ts'

const now = new Date('2026-12-14T08:00:00Z')
const later = (min: number) => new Date(now.getTime() + min * 60_000)

describe('passwords', () => {
  it('round-trips and rejects a wrong password', async () => {
    const h = await hashPassword('correct horse')
    expect(h.startsWith('scrypt$')).toBe(true)
    expect(await verifyPassword('correct horse', h)).toBe(true)
    expect(await verifyPassword('wrong horse', h)).toBe(false)
  })
  it('two hashes of the same password differ (salted)', async () => expect(await hashPassword('pw123456')).not.toBe(await hashPassword('pw123456')))
  it('a malformed stored hash is false, not a crash', async () => expect(await verifyPassword('x', 'abc')).toBe(false))
})

describe('access and mfa tokens', () => {
  it('verifies within 15 minutes and carries sub and roles', async () => {
    const t = await signAccess(cfg, 'a1', ['passenger'], now)
    expect(await verifyAccess(cfg, t, later(14))).toEqual({ sub: 'a1', roles: ['passenger'] })
  })
  it('expires after 15 minutes', async () => expect(await verifyAccess(cfg, await signAccess(cfg, 'a1', ['passenger'], now), later(16))).toBeNull())
  it('rejects another secret', async () => {
    const t = await signAccess({ ...cfg, jwtSecret: 'another-secret-that-is-32-chars-long!!' }, 'a1', ['passenger'], now)
    expect(await verifyAccess(cfg, t, now)).toBeNull()
  })
  it('garbage is null', async () => expect(await verifyAccess(cfg, 'not.a.jwt', now)).toBeNull())
  it('an mfa token is not an access token, and the reverse', async () => {
    const m = await signMfa(cfg, 'a1', now)
    expect(await verifyAccess(cfg, m, now)).toBeNull()
    expect(await verifyMfa(cfg, m, later(4))).toMatchObject({ sub: 'a1' })
    expect(await verifyMfa(cfg, m, later(6))).toBeNull()
    expect(await verifyMfa(cfg, await signAccess(cfg, 'a1', ['admin'], now), now)).toBeNull()
  })
  it('an mfa token can carry a setup secret', async () => {
    const m = await signMfa(cfg, 'a1', now, 'JBSWY3DPEHPK3PXP')
    expect(await verifyMfa(cfg, m, now)).toEqual({ sub: 'a1', secret: 'JBSWY3DPEHPK3PXP' })
  })
  it('opaque tokens are 32 random bytes in base64url', () => {
    const t = newOpaqueToken()
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(newOpaqueToken()).not.toBe(t)
    expect(sha256(t)).toMatch(/^[a-f0-9]{64}$/)
  })
})

describe('TOTP (RFC 6238 SHA-1 vectors)', () => {
  const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ' // ASCII "12345678901234567890"
  const at = (s: number) => new Date(s * 1000)
  it('59 s', () => expect(totpCode(SECRET, at(59))).toBe('287082'))
  it('1111111109 s', () => expect(totpCode(SECRET, at(1111111109))).toBe('081804'))
  it('1111111111 s', () => expect(totpCode(SECRET, at(1111111111))).toBe('050471'))
  it('accepts one step either side, not two', () => {
    const t = 1_800_000_000
    const code = totpCode(SECRET, at(t))
    expect(verifyTotp(SECRET, code, at(t - 30))).toBe(true)
    expect(verifyTotp(SECRET, code, at(t + 30))).toBe(true)
    expect(verifyTotp(SECRET, code, at(t + 60))).toBe(false)
    expect(verifyTotp(SECRET, '12345', at(t))).toBe(false)
  })
  it('new secrets are 32 base32 chars (20 bytes) and the URL names TODA-GO', () => {
    const s = newTotpSecret()
    expect(s).toMatch(/^[A-Z2-7]{32}$/)
    expect(otpauthUrl(s, 'ana@mail.com')).toBe(`otpauth://totp/TODA-GO:ana%40mail.com?secret=${s}&issuer=TODA-GO`)
  })
})

describe('email codes', () => {
  it('are always 6 digits', () => {
    for (let i = 0; i < 200; i++) expect(newEmailCode()).toMatch(/^\d{6}$/)
  })
  it('hash differently per purpose and account', () => {
    const a = hashEmailCode(cfg, 'verify_email', 'a1', '123456')
    expect(a).not.toBe(hashEmailCode(cfg, 'reset_password', 'a1', '123456'))
    expect(a).not.toBe(hashEmailCode(cfg, 'verify_email', 'a2', '123456'))
    expect(a).toBe(hashEmailCode(cfg, 'verify_email', 'a1', '123456'))
  })
})
