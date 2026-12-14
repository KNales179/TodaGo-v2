import { describe, expect, it } from 'vitest'
import { distanceToLineM, haversineM } from '../../src/geo/distance.ts'
import { DLAT, DLON, LAT0, LON0 } from '../routing/fixtures.ts'

// A road running 1 km east from (LON0, LAT0); DLON and DLAT are 100 m.
const road: [number, number][] = [
  [LON0, LAT0],
  [LON0 + 5 * DLON, LAT0],
  [LON0 + 10 * DLON, LAT0],
]

describe('distanceToLineM', () => {
  it('is zero on the line', () => {
    expect(distanceToLineM([LON0 + 2.5 * DLON, LAT0], road)).toBeLessThan(0.5)
  })

  it('measures straight across to the nearest part of the line', () => {
    expect(distanceToLineM([LON0 + 7 * DLON, LAT0 + DLAT], road)).toBeCloseTo(100, 0)
    expect(distanceToLineM([LON0 + 3 * DLON, LAT0 - 1.5 * DLAT], road)).toBeCloseTo(150, 0)
  })

  it('measures to the end of the line from past its end', () => {
    const past: [number, number] = [LON0 + 13 * DLON, LAT0 + 4 * DLAT]
    expect(distanceToLineM(past, road)).toBeCloseTo(haversineM(past[0], past[1], road[2][0], road[2][1]), 0)
  })

  it('handles a one-point line, and an empty one is infinitely far', () => {
    expect(distanceToLineM([LON0, LAT0 + DLAT], [[LON0, LAT0]])).toBeCloseTo(100, 0)
    expect(distanceToLineM([LON0, LAT0], [])).toBe(Infinity)
  })
})
