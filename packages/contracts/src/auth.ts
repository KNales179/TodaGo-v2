// Login, sign-up, email codes and password reset (spec §12).
import { z } from 'zod'
import { EmailSchema, NameSchema, PasswordSchema, PhoneSchema, type Role } from './common.ts'

const base = { email: EmailSchema, password: PasswordSchema, name: NameSchema, phone: PhoneSchema }

export const CapacitySchema = z.union([z.literal(4), z.literal(6)])

export const RegisterBody = z.discriminatedUnion('role', [
  z.object({ role: z.literal('passenger'), ...base }),
  z.object({
    role: z.literal('driver'),
    ...base,
    licenseNo: z.string().trim().min(3).max(40),
    plate: z.string().trim().min(2).max(20),
    trikeColor: z.string().trim().min(1).max(30),
    capacity: CapacitySchema,
  }),
])
export type RegisterBody = z.infer<typeof RegisterBody>

export const LoginBody = z.object({ email: EmailSchema, password: z.string().min(1).max(128) })
export const RefreshBody = z.object({ refreshToken: z.string().min(1).max(200) })
export const EmailBody = z.object({ email: EmailSchema })
export const CodeBody = z.object({ email: EmailSchema, code: z.string().regex(/^\d{6}$/, 'A 6-digit code') })
export const ResetBody = z.object({ resetToken: z.string().min(1).max(200), password: PasswordSchema })
export const MfaBody = z.object({ mfaToken: z.string().min(1).max(2000), code: z.string().regex(/^\d{6}$/, 'A 6-digit code') })

export interface AccountOut {
  id: string
  email: string
  roles: Role[]
  status: 'active' | 'suspended' | 'banned'
  suspendedUntil: string | null
  emailVerified: boolean
}

export interface TokensOut {
  accessToken: string
  refreshToken: string
  account: AccountOut
}

/** In demo mode the demo admin's `verify` carries the current code (spec §16). */
export type MfaOut = { mfa: 'verify'; mfaToken: string; demoCode?: string } | { mfa: 'setup'; mfaToken: string; secret: string; otpauthUrl: string }
