import { describe, expect, it } from 'vitest'
import { pick, rng } from '../src/index.ts'

describe('rng', () => {
  it('gives the same sequence for the same seed', () => {
    const a = rng(42)
    const b = rng(42)
    expect([a(), a(), a()]).toEqual([b(), b(), b()])
  })
  it('stays in [0, 1) and differs between seeds', () => {
    const r = rng(7)
    const vals = Array.from({ length: 1000 }, () => r())
    expect(vals.every((v) => v >= 0 && v < 1)).toBe(true)
    expect(rng(1)()).not.toBe(rng(2)())
  })
  it('picks from a list', () => {
    expect(['a', 'b', 'c']).toContain(pick(rng(3), ['a', 'b', 'c']))
  })
})
