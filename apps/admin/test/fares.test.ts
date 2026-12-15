import { DEFAULT_FARE_CONFIG } from '@todago/core'
import { describe, expect, it } from 'vitest'
import { configToForm, fareDiff, fareErrors, formToConfig } from '../src/features/fares/fares.logic.ts'

describe('fares logic', () => {
  it('accepts the defaults', () => expect(fareErrors(DEFAULT_FARE_CONFIG)).toEqual({}))

  it('flags a negative fare and a percent over 100 by field', () => {
    const bad = { ...DEFAULT_FARE_CONFIG, regular: { ...DEFAULT_FARE_CONFIG.regular, baseFare: -5 }, discounts: { ...DEFAULT_FARE_CONFIG.discounts, percent: 150 } }
    const e = fareErrors(bad)
    expect(Object.keys(e).sort()).toEqual(['discounts.percent', 'regular.baseFare'])
    expect(e['regular.baseFare']).toBe('Must be at least 0')
    expect(e['discounts.percent']).toBe('At most 100')
  })

  it('allows discounts on with nobody listed', () => expect(fareErrors({ ...DEFAULT_FARE_CONFIG, discounts: { enabled: true, percent: 20, appliesTo: [] } })).toEqual({}))

  it('round-trips the form, leaving empty short-trip fields out', () => {
    const f = configToForm(DEFAULT_FARE_CONFIG)
    expect(f.special.shortKm).toBe('1')
    expect(formToConfig(f)).toEqual(DEFAULT_FARE_CONFIG)
    const noShort = formToConfig({ ...f, special: { ...f.special, shortKm: '', shortFare: '' } })
    expect('shortKm' in noShort.special).toBe(false)
  })

  it('an empty number box is an error, not zero', () => {
    const f = configToForm(DEFAULT_FARE_CONFIG)
    expect(fareErrors(formToConfig({ ...f, regular: { ...f.regular, baseFare: '' } }))).toHaveProperty(['regular.baseFare'], 'Enter a number')
  })

  it('lists what changed between versions', () => {
    const next = { ...DEFAULT_FARE_CONFIG, regular: { ...DEFAULT_FARE_CONFIG.regular, baseFare: 25 }, discounts: { ...DEFAULT_FARE_CONFIG.discounts, appliesTo: ['senior' as const] } }
    expect(fareDiff(DEFAULT_FARE_CONFIG, next)).toEqual(['regular.baseFare', 'discounts.appliesTo'])
    expect(fareDiff(DEFAULT_FARE_CONFIG, DEFAULT_FARE_CONFIG)).toEqual([])
  })
})
