import { describe, expect, it } from 'vitest'
import { addSegment, emptyWeek, removeSegment, scheduleErrors, setSegment, WEEK_DAYS } from '../src/features/schedule/schedule.logic.ts'

describe('schedule editor logic', () => {
  it('starts empty and adds a segment after the last one', () => {
    let w = emptyWeek()
    expect(WEEK_DAYS.every((d) => w.days[d].length === 0)).toBe(true)
    w = addSegment(w, 'monday')
    expect(w.days.monday).toEqual([{ start: '00:00', end: '24:00', allowed: 'both' }])
    w = setSegment(w, 'monday', 0, { end: '12:00' })
    w = addSegment(w, 'monday')
    expect(w.days.monday[1]).toEqual({ start: '12:00', end: '24:00', allowed: 'both' })
    expect(removeSegment(w, 'monday', 0).days.monday).toHaveLength(1)
  })
  it('reports schema errors by day, row and field', () => {
    const w = setSegment(addSegment(emptyWeek(), 'friday'), 'friday', 0, { start: '13:00', end: '09:00' })
    expect(scheduleErrors(w)).toEqual({ 'friday.0.end': 'start must be before end' })
    expect(scheduleErrors(setSegment(w, 'friday', 0, { start: '7:00' }))).toHaveProperty(['friday.0.start'])
    expect(scheduleErrors(emptyWeek())).toEqual({})
  })
})
