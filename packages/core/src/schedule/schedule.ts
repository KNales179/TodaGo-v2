// The trike colour-day schedule (docs/spec/rules.md §13): which trike colours may run at a given Lucena time.

export type SegmentAllowed = 'none' | 'yellow' | 'green' | 'both'
export interface ScheduleSegment {
  /** 'HH:mm', inclusive. */
  start: string
  /** 'HH:mm', exclusive; '24:00' is the end of the day. */
  end: string
  allowed: SegmentAllowed
}
export type WeekDay = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday'
export interface Schedule {
  days: Record<WeekDay, ScheduleSegment[]>
}

export const WEEK_DAYS: readonly WeekDay[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
/** Lucena is UTC+8 all year (no daylight saving in the Philippines). */
export const LUCENA_UTC_OFFSET_MIN = 480

const lucena = (at: Date) => new Date(at.getTime() + LUCENA_UTC_OFFSET_MIN * 60_000)
// getUTCDay: 0 is Sunday.
const UTC_DAY: readonly WeekDay[] = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

export function hhmmToMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h! * 60 + m!
}

/** 'YYYY-MM-DD' of the calendar day in Lucena. */
export function lucenaDay(at: Date): string {
  return lucena(at).toISOString().slice(0, 10)
}

/** No schedule, or no segment covering the time, allows everyone; an empty schedule never blocks every driver. */
export function scheduleAllows(schedule: Schedule | null, trikeColor: string, at: Date): boolean {
  if (!schedule) return true
  const local = lucena(at)
  const day = UTC_DAY[local.getUTCDay()]!
  const minute = local.getUTCHours() * 60 + local.getUTCMinutes()
  const seg = (schedule.days[day] ?? []).find((s) => hhmmToMin(s.start) <= minute && minute < hhmmToMin(s.end))
  if (!seg || seg.allowed === 'both') return true
  if (seg.allowed === 'none') return false
  return trikeColor.trim().toLowerCase() === seg.allowed
}
