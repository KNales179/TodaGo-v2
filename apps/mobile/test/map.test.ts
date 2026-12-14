import { loadPack, type LngLat, type Ring } from '@todago/core'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { boxAround, fitView, roadsInBox } from '../src/features/map/map.logic.ts'

const DIR = join(__dirname, '../../../packs/lucena')
const buf = readFileSync(join(DIR, 'roads.bin'))
const pack = loadPack({ roadsBin: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, boundary: JSON.parse(readFileSync(join(DIR, 'boundary.json'), 'utf8')) as Ring[] })
const TERMINAL: LngLat = [121.6172, 13.9318]
const MALL: LngLat = [121.6012, 13.9415]

describe('fitView', () => {
  it('fits every point inside the padding, both ways', () => {
    const v = fitView([TERMINAL, MALL, [121.61, 13.935]], 360, 640, 32)
    for (const p of [TERMINAL, MALL]) {
      const [x, y] = v.project(p)
      expect(x).toBeGreaterThanOrEqual(32 - 1e-6)
      expect(x).toBeLessThanOrEqual(360 - 32 + 1e-6)
      expect(y).toBeGreaterThanOrEqual(32 - 1e-6)
      expect(y).toBeLessThanOrEqual(640 - 32 + 1e-6)
    }
    // North is up: the mall (further north) is drawn higher.
    expect(v.project(MALL)[1]).toBeLessThan(v.project(TERMINAL)[1])
  })

  it('keeps metres square (cos-latitude scaling) and centres a single point', () => {
    const v = fitView([TERMINAL], 300, 300, 20)
    const [x, y] = v.project(TERMINAL)
    expect(x).toBeCloseTo(150)
    expect(y).toBeCloseTo(150)
    const a = v.project([TERMINAL[0] + 0.001, TERMINAL[1]])
    const b = v.project([TERMINAL[0], TERMINAL[1] + 0.001])
    const east = a[0] - x
    const north = y - b[1]
    expect(east / north).toBeCloseTo(Math.cos((TERMINAL[1] * Math.PI) / 180), 3)
  })

  it('inverts a tap back to a point', () => {
    const v = fitView([TERMINAL, MALL], 360, 640, 32)
    const back = v.unproject(v.project(MALL))
    expect(back[0]).toBeCloseTo(MALL[0], 9)
    expect(back[1]).toBeCloseTo(MALL[1], 9)
  })
})

describe('roadsInBox', () => {
  it('returns at most `max` roads, each touching the box, drawn once per two-way road', () => {
    const box = boxAround([TERMINAL, MALL], 0.002)
    const lines = roadsInBox(pack, box, 400)
    expect(lines.length).toBeGreaterThan(20)
    expect(lines.length).toBeLessThanOrEqual(400)
    const touching = lines.filter((l) => l.some(([x, y]) => x >= box.w - 0.01 && x <= box.e + 0.01 && y >= box.s - 0.01 && y <= box.n + 0.01))
    expect(touching.length).toBe(lines.length)
    const keys = new Set(lines.map((l) => JSON.stringify([l[0], l.at(-1)].sort())))
    expect(keys.size).toBe(lines.length)
  })

  it('finds nothing far from Lucena', () => {
    expect(roadsInBox(pack, { w: 120, e: 120.01, s: 10, n: 10.01 }, 100)).toEqual([])
  })
})
