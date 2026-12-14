import { describe, expect, it } from 'vitest'
import { en } from '../src/lib/i18n/en.ts'
import { errorMessage, KNOWN_CODES } from '../src/lib/errors.ts'

describe('error messages', () => {
  it('every code the API can send has its own English message', () => {
    for (const code of KNOWN_CODES) expect(Object.keys(en), code).toContain(`err.${code}`)
  })

  it('a known code reads its message; an unknown one the generic message', () => {
    expect(errorMessage('quote_used')).toBe(en['err.quote_used'])
    expect(errorMessage('something_new')).toBe(en['err.unknown'])
  })
})
