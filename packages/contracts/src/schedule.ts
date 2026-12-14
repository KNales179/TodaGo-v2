// The trike colour-day schedule (spec §13).
import type { Schedule } from '@todago/core'
import { z } from 'zod'

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5))

const Segment = z
  .object({
    start: z.string().regex(HHMM, 'HH:mm'),
    end: z.string().refine((s) => s === '24:00' || HHMM.test(s), 'HH:mm or 24:00'),
    allowed: z.enum(['none', 'yellow', 'green', 'both']),
  })
  .refine((s) => toMin(s.start) < toMin(s.end), { message: 'start must be before end', path: ['end'] })

const Day = z.array(Segment).max(48)

export const ScheduleBody: z.ZodType<Schedule> = z.object({
  days: z.object({ monday: Day, tuesday: Day, wednesday: Day, thursday: Day, friday: Day, saturday: Day, sunday: Day }),
})
export type ScheduleOut = { schedule: Schedule | null }
