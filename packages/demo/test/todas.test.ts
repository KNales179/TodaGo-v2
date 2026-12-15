import { distanceToLineM, matchToda } from '@todago/core'
import { describe, expect, it } from 'vitest'
import { SAMPLE_TODAS, toTodaLines } from '../src/index.ts'

const lines = toTodaLines(SAMPLE_TODAS, (k) => k)

describe('sample TODAs', () => {
  it('has six with unique names and real lines', () => {
    expect(SAMPLE_TODAS).toHaveLength(6)
    expect(new Set(SAMPLE_TODAS.map((t) => t.name)).size).toBe(6)
    for (const t of SAMPLE_TODAS) {
      expect(t.lines.filter((l) => l.isMain)).toHaveLength(1)
      for (const l of t.lines) expect(l.path.length).toBeGreaterThanOrEqual(2)
    }
  })
  it('puts every stop on its line', () => {
    for (const t of SAMPLE_TODAS) for (const l of t.lines) for (const s of l.stops) expect(distanceToLineM(s.point, l.path)).toBeLessThan(60)
  })
  it('matches a trip along the main line to its TODA', () => {
    for (const t of SAMPLE_TODAS) {
      const main = t.lines.find((l) => l.isMain)!
      const m = matchToda(main.path[0]!, main.stops.at(-1)!.point, lines)
      expect(m.todaId).toBe(t.key)
    }
  })
  it('lists the main line first for core', () => {
    const molave = lines.find((l) => l.id === 'molave')!
    expect(molave.lines[0]).toEqual(SAMPLE_TODAS.find((t) => t.key === 'molave')!.lines.find((l) => l.isMain)!.path)
  })
})
