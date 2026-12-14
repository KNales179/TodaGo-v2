// Fare rules as the admin edits them (spec §2, §12), checked against core's FareConfig type.
import type { FareConfig } from '@todago/core'
import { z } from 'zod'
import { DISCOUNT_KINDS } from './me.ts'

const money = z.number().finite().min(0)

const FareRuleSchema = z.object({
  baseKm: z.number().finite().positive(),
  baseFare: money,
  addlPerKm: money,
  chargeMode: z.enum(['per_passenger', 'per_trip']),
  shortKm: z.number().finite().positive().optional(),
  shortFare: money.optional(),
})

export const FareConfigSchema: z.ZodType<FareConfig> = z.object({
  regular: FareRuleSchema,
  special: FareRuleSchema,
  discounts: z.object({
    enabled: z.boolean(),
    percent: z.number().int().min(0).max(100),
    appliesTo: z.array(z.enum(DISCOUNT_KINDS)),
  }),
})

export interface FareVersionOut {
  version: number
  config: FareConfig
  effectiveFrom: string
  createdBy: string | null
}

export interface SyncOut {
  townPack: { town: string; version: number; manifestSha256: string } | null
  todaPack: { version: number }
  fares: { version: number }
}
