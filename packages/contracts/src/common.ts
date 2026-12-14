// Building blocks shared by every API schema (spec §12).
import { z } from 'zod'

export const ROLES = ['passenger', 'driver', 'president', 'admin', 'superAdmin'] as const
export const RoleSchema = z.enum(ROLES)
export type Role = z.infer<typeof RoleSchema>

/** [lng, lat], finite and in range. */
export const LngLatSchema = z.tuple([z.number().finite().min(-180).max(180), z.number().finite().min(-90).max(90)])

export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(254))

export const PasswordSchema = z.string().min(8).max(128)

/** 09XXXXXXXXX or +639XXXXXXXXX in, +639XXXXXXXXX out. */
export const PhoneSchema = z
  .string()
  .trim()
  .regex(/^(09|\+639)\d{9}$/, 'Use 09XXXXXXXXX or +639XXXXXXXXX')
  .transform((s) => (s.startsWith('09') ? `+63${s.slice(1)}` : s))

export const ObjectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, 'Not an id')

export const NameSchema = z.string().trim().min(1).max(80)
