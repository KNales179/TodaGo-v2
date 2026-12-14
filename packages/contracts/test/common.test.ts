import { describe, expect, it } from 'vitest'
import { EmailSchema, LngLatSchema, PhoneSchema } from '../src/index.ts'

describe('common schemas', () => {
  it('normalises a 09 phone to +63', () => expect(PhoneSchema.parse('09171234567')).toBe('+639171234567'))
  it('keeps a +63 phone', () => expect(PhoneSchema.parse('+639171234567')).toBe('+639171234567'))
  it('rejects a short phone', () => expect(() => PhoneSchema.parse('0917123')).toThrow())
  it('rejects NaN coordinates', () => expect(() => LngLatSchema.parse([Number.NaN, 13])).toThrow())
  it('rejects out-of-range longitude', () => expect(() => LngLatSchema.parse([200, 13])).toThrow())
  it('trims and lowercases email', () => expect(EmailSchema.parse(' Ana@Mail.com ')).toBe('ana@mail.com'))
})
