import { describe, expect, it } from 'vitest'
import { lucenaDay, scheduleAllows, type Schedule, type ScheduleSegment } from '../../src/index.ts'

const EMPTY: Schedule['days'] = { monday: [], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [], sunday: [] }
const monday = (...segs: ScheduleSegment[]): Schedule => ({ days: { ...EMPTY, monday: segs } })
// Monday 2026-12-14, 08:30 in Lucena (UTC+8).
const at = new Date('2026-12-14T00:30:00Z')

describe('scheduleAllows', () => {
  it('no schedule allows everyone', () => {
    expect(scheduleAllows(null, 'yellow', at)).toBe(true)
  })

  it('an uncovered time allows everyone', () => {
    expect(scheduleAllows(monday({ start: '10:00', end: '12:00', allowed: 'none' }), 'yellow', at)).toBe(true)
  })

  it('both and none', () => {
    expect(scheduleAllows(monday({ start: '08:00', end: '09:00', allowed: 'both' }), 'Green', at)).toBe(true)
    expect(scheduleAllows(monday({ start: '08:00', end: '09:00', allowed: 'none' }), 'yellow', at)).toBe(false)
  })

  it('colour must match, trimmed and lowercased', () => {
    const s = monday({ start: '08:00', end: '09:00', allowed: 'yellow' })
    expect(scheduleAllows(s, ' Yellow ', at)).toBe(true)
    expect(scheduleAllows(s, 'green', at)).toBe(false)
    expect(scheduleAllows(s, 'blue', at)).toBe(false)
  })

  it('segments use Lucena time and end is exclusive', () => {
    expect(scheduleAllows(monday({ start: '08:30', end: '09:00', allowed: 'none' }), 'yellow', at)).toBe(false)
    expect(scheduleAllows(monday({ start: '07:00', end: '08:30', allowed: 'none' }), 'yellow', at)).toBe(true)
    // Sunday 23:30 UTC is Monday 07:30 in Lucena.
    const sundayUtc = new Date('2026-12-13T23:30:00Z')
    expect(scheduleAllows(monday({ start: '07:00', end: '08:00', allowed: 'none' }), 'yellow', sundayUtc)).toBe(false)
    const late = new Date('2026-12-14T15:59:00Z') // Monday 23:59
    expect(scheduleAllows(monday({ start: '23:00', end: '24:00', allowed: 'none' }), 'yellow', late)).toBe(false)
  })
})

describe('lucenaDay', () => {
  it('is the calendar day in Lucena', () => {
    expect(lucenaDay(new Date('2026-12-14T16:30:00Z'))).toBe('2026-12-15')
    expect(lucenaDay(new Date('2026-12-14T15:59:00Z'))).toBe('2026-12-14')
  })
})
