// The pretend position (spec §16): demo people are always in Lucena, wherever the phone really is.
import type { LngLat } from '@todago/core'
import { describe, expect, it } from 'vitest'
import { pretendPoint } from '../src/lib/pretend.logic.ts'

const LUCENA: LngLat = [121.6175, 13.9373]
const MANILA: LngLat = [120.9842, 14.5995]
const FALLBACK: LngLat = [121.61, 13.94]
const inLucena = (p: LngLat) => Math.abs(p[0] - 121.6) < 0.1 && Math.abs(p[1] - 13.94) < 0.1

describe('pretendPoint', () => {
  it('outside the demo, the real point (or none)', () => {
    expect(pretendPoint({ real: MANILA, inLucena, demo: null, fallback: FALLBACK })).toEqual(MANILA)
    expect(pretendPoint({ real: null, inLucena, demo: null, fallback: FALLBACK })).toBeNull()
  })
  it('the phone demo always uses the fallback', () => {
    expect(pretendPoint({ real: LUCENA, inLucena, demo: 'phone', fallback: FALLBACK })).toEqual(FALLBACK)
    expect(pretendPoint({ real: null, inLucena, demo: 'phone', fallback: FALLBACK })).toEqual(FALLBACK)
  })
  it('the server demo uses the real point in Lucena, else the fallback', () => {
    expect(pretendPoint({ real: LUCENA, inLucena, demo: 'server', fallback: FALLBACK })).toEqual(LUCENA)
    expect(pretendPoint({ real: MANILA, inLucena, demo: 'server', fallback: FALLBACK })).toEqual(FALLBACK)
    expect(pretendPoint({ real: null, inLucena, demo: 'server', fallback: FALLBACK })).toEqual(FALLBACK)
  })
})
