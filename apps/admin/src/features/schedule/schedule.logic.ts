// The colour-day schedule as a week of segments (spec §13, §15), checked with the API's own schema.
import { ScheduleBody } from '@todago/contracts'
import type { Schedule, ScheduleSegment } from '@todago/core'
import { issuesByPath } from '../../lib/issues.ts'

export const WEEK_DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const
export type Day = (typeof WEEK_DAYS)[number]

export const emptyWeek = (): Schedule => ({ days: { monday: [], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [], sunday: [] } })

const withDay = (w: Schedule, day: Day, segs: ScheduleSegment[]): Schedule => ({ days: { ...w.days, [day]: segs } })

/** A new segment from where the day's last one ends to midnight, allowing both colours. */
export function addSegment(w: Schedule, day: Day): Schedule {
  const last = w.days[day].at(-1)
  const start = last && last.end !== '24:00' ? last.end : last ? '23:00' : '00:00'
  return withDay(w, day, [...w.days[day], { start, end: '24:00', allowed: 'both' }])
}

export const setSegment = (w: Schedule, day: Day, i: number, patch: Partial<ScheduleSegment>): Schedule => withDay(w, day, w.days[day].map((s, j) => (j === i ? { ...s, ...patch } : s)))

export const removeSegment = (w: Schedule, day: Day, i: number): Schedule => withDay(w, day, w.days[day].filter((_, j) => j !== i))

/** `{ 'friday.0.end': 'start must be before end' }` from the schema's issues. */
export function scheduleErrors(w: Schedule): Record<string, string> {
  const r = ScheduleBody.safeParse(w)
  return r.success ? {} : issuesByPath(r.error.issues, 1)
}
