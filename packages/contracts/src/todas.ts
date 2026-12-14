// TODAs, their route lines, presidents and invites (spec §12).
import { z } from 'zod'
import { LngLatSchema, NameSchema, ObjectIdSchema } from './common.ts'

export const TodaBody = z.object({
  name: NameSchema,
  terminal: LngLatSchema,
  /** Driver-zone radius around the terminal; 0 means the default (100 m). */
  zoneRadiusM: z.number().int().min(0).max(5000).default(0),
  barangay: z.string().trim().max(80).default(''),
  active: z.boolean().default(true),
})
export const TodaPatch = z.object({
  name: NameSchema.optional(),
  terminal: LngLatSchema.optional(),
  zoneRadiusM: z.number().int().min(0).max(5000).optional(),
  barangay: z.string().trim().max(80).optional(),
  active: z.boolean().optional(),
})

const StopSchema = z.object({ name: NameSchema, point: LngLatSchema })

export const LineBody = z.object({
  name: NameSchema,
  path: z.array(LngLatSchema).min(2, 'A line needs at least 2 points').max(5000),
  stops: z.array(StopSchema).max(200).default([]),
  isMain: z.boolean().default(false),
})
export const LinePatch = z.object({
  name: NameSchema.optional(),
  path: z.array(LngLatSchema).min(2, 'A line needs at least 2 points').max(5000).optional(),
  stops: z.array(StopSchema).max(200).optional(),
  isMain: z.boolean().optional(),
})

export const DriverRefBody = z.object({ driverAccountId: ObjectIdSchema })

export interface LineOut {
  id: string
  todaId: string
  name: string
  path: [number, number][]
  stops: { name: string; point: [number, number] }[]
  isMain: boolean
}

export interface TodaOut {
  id: string
  name: string
  terminal: [number, number]
  zoneRadiusM: number
  barangay: string
  active: boolean
  lines?: LineOut[]
}

export interface InviteOut {
  id: string
  todaId: string
  todaName: string
  driverAccountId: string
  status: 'pending' | 'accepted' | 'cancelled'
  createdAt: string
}
