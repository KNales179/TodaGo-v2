import type { SignOut } from '@todago/contracts'
import { describe, expect, it } from 'vitest'
import { dayRange, weekRange } from '../src/features/profile/earnings.logic.ts'
import { cloudinaryForm } from '../src/features/profile/upload.logic.ts'

describe('cloudinaryForm', () => {
  it('sends exactly the fields the server signed, to the image upload endpoint, and names the saved document', () => {
    const sign: SignOut = { cloudName: 'todago-demo', apiKey: '123', timestamp: 1765699200, signature: 'abc', folder: 'todago/id_photo/a1', publicId: 'f00d', type: 'authenticated' }
    const f = cloudinaryForm(sign)
    expect(f.url).toBe('https://api.cloudinary.com/v1_1/todago-demo/image/upload')
    expect(f.fields).toEqual({ api_key: '123', timestamp: '1765699200', signature: 'abc', folder: 'todago/id_photo/a1', public_id: 'f00d', type: 'authenticated' })
    expect(f.documentId).toBe('todago/id_photo/a1/f00d')
  })
})

describe('earnings ranges in Lucena days (UTC+8)', () => {
  it('today is the Lucena date, even when UTC is still yesterday', () => {
    // 2026-12-14 20:30 UTC is 2026-12-15 04:30 in Lucena.
    expect(dayRange(Date.parse('2026-12-14T20:30:00Z'))).toEqual({ from: '2026-12-15', to: '2026-12-15' })
  })

  it('the last 7 days end today and start 6 days before', () => {
    expect(weekRange(Date.parse('2026-12-14T08:00:00Z'))).toEqual({ from: '2026-12-08', to: '2026-12-14' })
  })
})
