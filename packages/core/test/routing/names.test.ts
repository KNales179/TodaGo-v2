import { describe, expect, it } from 'vitest'
import { nameLookup } from '../../src/routing/names.ts'

describe('nameLookup', () => {
  it("finds each way's name, and none for an unnamed way", () => {
    const name = nameLookup({ names: ['Quezon Avenue', 'Gomez Street'], ways: [31, 0, 32, 0, 35, 1] })
    expect(name(31)).toBe('Quezon Avenue')
    expect(name(35)).toBe('Gomez Street')
    expect(name(33)).toBeNull()
  })

  it('a pack without names names nothing', () => {
    expect(nameLookup(null)(31)).toBeNull()
  })
})
