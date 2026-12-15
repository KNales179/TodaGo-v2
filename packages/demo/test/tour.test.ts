import { describe, expect, it } from 'vitest'
import { tourStep } from '../src/index.ts'

const script = [
  { id: 'a', target: 'one' },
  { id: 'b', target: 'two' },
  { id: 'c', target: 'three' },
]
const showing = (...ids: string[]) => (t: string) => ids.includes(t)

describe('tourStep', () => {
  it('shows the first visible step at or after from', () => {
    expect(tourStep(script, 0, showing('one', 'two'))?.step.id).toBe('a')
    expect(tourStep(script, 1, showing('one', 'two'))?.index).toBe(1)
  })
  it('skips a step whose target is not showing', () => {
    expect(tourStep(script, 0, showing('three'))?.step.id).toBe('c')
  })
  it('never goes back to an earlier step', () => {
    expect(tourStep(script, 2, showing('one'))).toBeNull()
  })
  it('is done past the end', () => {
    expect(tourStep(script, 3, showing('one', 'two', 'three'))).toBeNull()
  })
  it('shows nothing while no target is visible', () => {
    expect(tourStep(script, 0, showing())).toBeNull()
  })
})
