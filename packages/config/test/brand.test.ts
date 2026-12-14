import { expect, test } from 'vitest'
import { brand, contrastRatio, cssVars, TOKENS } from '../src/index.ts'
import preset from '../tailwind-preset.cjs'

const TEXT = ['ink', 'muted', 'primary', 'accentText', 'error'] as const

for (const mode of ['light', 'dark'] as const)
  for (const fg of TEXT)
    for (const bg of ['bg', 'surface'] as const)
      test(`${mode} ${fg} on ${bg} ≥ 4.5`, () =>
        expect(contrastRatio(brand.colors[mode][fg], brand.colors[mode][bg])).toBeGreaterThanOrEqual(4.5))

test('onPrimary on primary ≥ 4.5 both modes', () => {
  for (const mode of ['light', 'dark'] as const)
    expect(contrastRatio(brand.colors[mode].onPrimary, brand.colors[mode].primary)).toBeGreaterThanOrEqual(4.5)
})

test('contrastRatio black on white is 21', () => expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 1))

test('logo red is kept as accent', () => expect(brand.colors.light.accent).toBe('#da2d2f'))

test('preset exposes every token', () =>
  expect(Object.keys(preset.theme.extend.colors).sort()).toEqual([...TOKENS].sort()))

test('cssVars gives rgb channels per token', () => {
  expect(cssVars('light')['--color-primary']).toBe('20 76 147')
  expect(cssVars('dark')['--color-bg']).toBe('11 20 36')
})
