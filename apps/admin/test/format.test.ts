import { describe, expect, it } from 'vitest'
import { ago, peso, when } from '../src/lib/format.ts'

describe('format', () => {
  it('shows times in Lucena', () => {
    expect(when('2026-12-14T08:00:00Z')).toBe('Dec 14, 2026, 4:00 PM')
  })
  it('shows pesos', () => {
    expect(peso(30)).toBe('₱30.00')
    expect(peso(1234.5)).toBe('₱1,234.50')
  })
  it('says how long ago', () => {
    const now = new Date('2026-12-14T08:00:00Z')
    expect(ago('2026-12-14T07:59:30Z', now)).toBe('just now')
    expect(ago('2026-12-14T07:55:00Z', now)).toBe('5 min ago')
    expect(ago('2026-12-14T05:00:00Z', now)).toBe('3 h ago')
    expect(ago('2026-12-12T08:00:00Z', now)).toBe('2 d ago')
  })
})
