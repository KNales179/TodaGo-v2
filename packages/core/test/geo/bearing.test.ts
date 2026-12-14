import { expect, test } from 'vitest'
import { angleDiffDeg, bearingDeg, distanceToLineM, distM } from '../../src/index.ts'

test('bearing due east ≈ 90', () => expect(bearingDeg([121.6, 13.93], [121.61, 13.93])).toBeCloseTo(90, 0))
test('bearing due north = 0', () => expect(bearingDeg([121.6, 13.93], [121.6, 13.94])).toBeCloseTo(0, 5))
test('bearing due west ≈ 270', () => expect(bearingDeg([121.61, 13.93], [121.6, 13.93])).toBeCloseTo(270, 0))
test('angleDiff wraps around north', () => expect(angleDiffDeg(350, 10)).toBe(20))
test('angleDiff max 180', () => expect(angleDiffDeg(0, 180)).toBe(180))
test('angleDiff is symmetric', () => expect(angleDiffDeg(10, 350)).toBe(20))
test('0.001° lng at Lucena ≈ 108 m', () => expect(distM([121.6, 13.93], [121.601, 13.93])).toBeCloseTo(108, 0))
test('distance to empty line is Infinity', () => expect(distanceToLineM([121.6, 13.93], [])).toBe(Infinity))
