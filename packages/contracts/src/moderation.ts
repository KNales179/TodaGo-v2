// Reports, appeals and ratings (spec §13).
import { z } from 'zod'
import { ObjectIdSchema } from './common.ts'

export const REPORT_KINDS = ['rude', 'unsafe_driving', 'overcharging', 'harassment', 'no_show', 'lost_item', 'other'] as const
export const REPORT_STATUSES = ['open', 'in_progress', 'resolved', 'dismissed'] as const

export const ReportBody = z
  .object({ bookingId: ObjectIdSchema, kind: z.enum(REPORT_KINDS), text: z.string().trim().max(1000).optional() })
  .refine((b) => b.kind !== 'other' || !!b.text, { message: 'Tell us what happened', path: ['text'] })
export const ReportPatch = z.object({ status: z.enum(['in_progress', 'resolved', 'dismissed']), note: z.string().trim().max(1000).optional() })

export interface ReportOut {
  id: string
  bookingId: string
  reporter: 'passenger' | 'driver'
  reporterId: string
  againstId: string | null
  kind: (typeof REPORT_KINDS)[number]
  text: string | null
  status: (typeof REPORT_STATUSES)[number]
  note: string | null
  at: string
  closedAt: string | null
}

export const AppealTokenBody = z.object({ appealToken: z.string().min(1).max(2000) })
export const AppealBody = AppealTokenBody.extend({ text: z.string().trim().min(10, 'At least 10 characters').max(2000) })
export const AppealDecisionBody = z.object({ decision: z.enum(['approved', 'rejected']), note: z.string().trim().max(1000).optional() })

export interface AppealOut {
  id: string
  accountId: string
  role: 'passenger' | 'driver'
  type: 'ban' | 'suspend'
  restrictionReason: string | null
  text: string
  status: 'pending' | 'approved' | 'rejected'
  note: string | null
  at: string
  decidedAt: string | null
}

export const RatingBody = z.object({ stars: z.number().int().min(1).max(5), comment: z.string().trim().max(500).optional() })
