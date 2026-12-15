// A person's own account pages, and the admin reviews of them (spec §12).
import { z } from 'zod'
import type { AccountOut } from './auth.ts'
import { NameSchema, PhoneSchema } from './common.ts'

export const DISCOUNT_KINDS = ['senior', 'pwd', 'student'] as const

/** Only these fields can be edited by the person; anything else in the body is dropped. */
export const PatchMeBody = z.object({
  name: NameSchema.optional(),
  phone: PhoneSchema.optional(),
  emergencyContact: z.object({ name: NameSchema, phone: PhoneSchema }).nullable().optional(),
  trikeColor: z.string().trim().min(1).max(30).optional(),
  /** Stage 3: the GCash number changes only through POST /v1/me/payout and an email code. */
  payout: z.never({ error: 'Change the GCash number with POST /v1/me/payout' }).optional(),
})
export type PatchMeBody = z.infer<typeof PatchMeBody>

export const PayoutBody = z.object({ gcashNumber: PhoneSchema })
export const CodeOnlyBody = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'A 6-digit code') })

export interface EarningsOut {
  days: { day: string; rides: number; total: number }[]
  total: number
}

export const DiscountBody = z.object({ kind: z.enum(DISCOUNT_KINDS), validUntil: z.coerce.date() })
export const DecisionBody = z.object({ decision: z.enum(['approved', 'rejected']), note: z.string().trim().max(500).optional() })

export const StatusBody = z
  .object({
    status: z.enum(['active', 'suspended', 'banned']),
    until: z.coerce.date().optional(),
    reason: z.string().trim().min(3).max(500),
  })
  .refine((b) => b.status !== 'suspended' || b.until, { message: 'A suspension needs an end date', path: ['until'] })

export interface PassengerOut {
  name: string
  phone: string
  emergencyContact: { name: string; phone: string } | null
  discount: { kind: (typeof DISCOUNT_KINDS)[number] | null; status: 'none' | 'pending' | 'approved' | 'rejected'; validUntil: string | null }
}

export interface DriverOut {
  name: string
  phone: string
  licenseNo: string
  plate: string
  trikeColor: string
  capacity: 4 | 6
  todaId: string | null
  isPresident: boolean
  verification: { status: 'pending' | 'approved' | 'rejected'; reviewedBy: string | null; note: string | null }
  payout: { gcashNumber: string | null }
}

export interface MeOut {
  /** `demo` is true for the demo logins (spec §16), so the phone uses a pretend position in Lucena. */
  account: AccountOut & { displayName: string | null; demo?: boolean }
  passenger?: PassengerOut
  driver?: DriverOut
}

export interface AuditOut {
  id: string
  actorId: string
  action: string
  targetType: string
  targetId: string
  details: Record<string, unknown>
  at: string
  /** The acting admin as stored now; null if the account no longer exists. */
  actor: { email: string; name: string | null } | null
}

export const UPLOAD_PURPOSES = ['id_photo', 'selfie', 'discount_id', 'gcash_qr'] as const
export const SignBody = z.object({ purpose: z.enum(UPLOAD_PURPOSES) })
export const DocumentBody = z.object({ purpose: z.enum(UPLOAD_PURPOSES), publicId: z.string().trim().min(1).max(200) })
export interface SignOut {
  cloudName: string
  apiKey: string
  timestamp: number
  signature: string
  folder: string
  publicId: string
  type: 'authenticated' | 'upload'
}
