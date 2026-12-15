import { describe, expect, it } from 'vitest'
import { addPoint, addStop, clearPath, draftErrors, emptyDraft, removeStop, undoPoint } from '../src/features/todas/line-draft.logic.ts'

describe('line draft', () => {
  it('adds, undoes and clears points', () => {
    let d = emptyDraft()
    d = addPoint(addPoint(d, [1, 2]), [3, 4])
    expect(d.path).toEqual([[1, 2], [3, 4]])
    expect(undoPoint(d).path).toEqual([[1, 2]])
    expect(clearPath(d).path).toEqual([])
    expect(undoPoint(emptyDraft()).path).toEqual([])
  })
  it('adds and removes named stops', () => {
    const d = addStop(addStop(emptyDraft(), 'Market', [1, 2]), 'Church', [3, 4])
    expect(d.stops.map((s) => s.name)).toEqual(['Market', 'Church'])
    expect(removeStop(d, 0).stops.map((s) => s.name)).toEqual(['Church'])
  })
  it('checks the draft as the API does', () => {
    expect(draftErrors({ ...emptyDraft(), name: 'Main', path: [[1, 2]] })).toEqual({ path: 'A line needs at least 2 points' })
    expect(draftErrors({ ...emptyDraft(), name: '', path: [[1, 2], [3, 4]] })).toHaveProperty('name')
    expect(draftErrors({ ...emptyDraft(), name: 'Main', path: [[1, 2], [3, 4]] })).toEqual({})
  })
})
