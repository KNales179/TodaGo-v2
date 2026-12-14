import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { assembleRings, pointInBoundary, type Ring } from '../../src/geo/boundary.ts'

describe('assembleRings', () => {
  test('joins open ways (in any direction) into one closed ring', () => {
    const rings = assembleRings([
      [[0, 0], [1, 0]],
      [[1, 1], [1, 0]], // reversed
      [[1, 1], [0, 1], [0, 0]],
    ])
    expect(rings).toHaveLength(1)
    expect(rings[0][0]).toEqual(rings[0][rings[0].length - 1])
    expect(rings[0]).toHaveLength(5)
  })
})

describe('pointInBoundary', () => {
  const square: Ring[] = [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]]
  test('inside and outside a simple ring', () => {
    expect(pointInBoundary(square, 1, 1)).toBe(true)
    expect(pointInBoundary(square, 3, 1)).toBe(false)
  })

  const file = 'public/packs/lucena/boundary.json'
  test.skipIf(!existsSync(file))('Lucena: the city centre is inside, Tayabas and Sariaya are outside', () => {
    const rings = JSON.parse(readFileSync(file, 'utf8')) as Ring[]
    expect(pointInBoundary(rings, 121.6172, 13.9318)).toBe(true)
    expect(pointInBoundary(rings, 121.59, 14.02)).toBe(false)
    expect(pointInBoundary(rings, 121.527, 13.963)).toBe(false) // Sariaya (the boundary takes in Lucena's bay waters, so no sea point)
  })
})
