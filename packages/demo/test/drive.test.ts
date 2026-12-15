import { haversineM, type LngLat } from '@todago/core'
import { describe, expect, it } from 'vitest'
import { pathLengthM, pointAlong } from '../src/index.ts'

const line: LngLat[] = [
  [121.6, 13.93],
  [121.61, 13.93],
]

describe('pointAlong', () => {
  const len = pathLengthM(line)
  it('starts at the start and ends at the end', () => {
    expect(pointAlong(line, 0)).toEqual(line[0])
    expect(pointAlong(line, len)).toEqual(line[1])
  })
  it('clamps past either end', () => {
    expect(pointAlong(line, len + 500)).toEqual(line[1])
    expect(pointAlong(line, -5)).toEqual(line[0])
  })
  it('finds the middle', () => {
    const mid = pointAlong(line, len / 2)
    expect(haversineM(...mid, 121.605, 13.93)).toBeLessThan(1)
  })
  it('walks across several segments', () => {
    const l: LngLat[] = [...line, [121.61, 13.94]]
    const p = pointAlong(l, pathLengthM(line) + 10)
    expect(p[0]).toBeCloseTo(121.61, 6)
    expect(p[1]).toBeGreaterThan(13.93)
  })
  it('handles a one-point path', () => {
    expect(pointAlong([line[0]!], 100)).toEqual(line[0])
  })
})
