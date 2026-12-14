import { afterEach, describe, expect, it } from 'vitest'
import { en } from '../src/lib/i18n/en.ts'
import { fil } from '../src/lib/i18n/fil.ts'
import { getLang, langFromLocale, setLang, t } from '../src/lib/i18n/index.ts'

afterEach(() => setLang('en'))

describe('i18n', () => {
  it('Filipino has exactly the English keys, none empty', () => {
    expect(Object.keys(fil).sort()).toEqual(Object.keys(en).sort())
    for (const [k, v] of Object.entries(fil)) expect(v.trim(), k).not.toBe('')
  })

  it('every {var} in an English message is in its Filipino one', () => {
    const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort()
    for (const k of Object.keys(en) as (keyof typeof en)[]) expect(vars(fil[k]), k).toEqual(vars(en[k]))
  })

  it('fills {vars} and follows the chosen language', () => {
    expect(t('ride.seats', { used: 2, total: 4 })).toBe('2 of 4 seats')
    setLang('fil')
    expect(getLang()).toBe('fil')
    expect(t('ride.seats', { used: 2, total: 4 })).toBe(fil['ride.seats'].replace('{used}', '2').replace('{total}', '4'))
  })

  it('picks Filipino for fil and tl locales, English otherwise', () => {
    expect(langFromLocale('fil-PH')).toBe('fil')
    expect(langFromLocale('tl')).toBe('fil')
    expect(langFromLocale('en-US')).toBe('en')
    expect(langFromLocale(null)).toBe('en')
  })
})
