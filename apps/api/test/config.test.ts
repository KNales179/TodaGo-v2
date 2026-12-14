import { describe, expect, it } from 'vitest'
import { loadConfig } from '../src/config.ts'

const BASE = { MONGODB_URI: 'mongodb://x', JWT_SECRET: 'j'.repeat(32), CODE_SECRET: 'c'.repeat(32) }

describe('loadConfig', () => {
  it('names a missing setting', () => expect(() => loadConfig({ ...BASE, JWT_SECRET: undefined })).toThrow('missing_setting: JWT_SECRET'))
  it('refuses a short secret', () => expect(() => loadConfig({ ...BASE, JWT_SECRET: 'short' })).toThrow('weak_setting: JWT_SECRET'))
  it('an empty PORT means 4000', () => expect(loadConfig({ ...BASE, PORT: '' }).port).toBe(4000))
  it('reads demo mode and CORS origins', () => {
    const c = loadConfig({ ...BASE, DEMO_MODE: 'true', CORS_ORIGINS: 'https://a.test, https://b.test' })
    expect(c.demoMode).toBe(true)
    expect(c.corsOrigins).toEqual(['https://a.test', 'https://b.test'])
    expect(c.rateLimit).toBe(true)
  })
  it('reads CLOUDINARY_URL, or none', () => {
    expect(loadConfig(BASE).cloudinary).toBeNull()
    expect(loadConfig({ ...BASE, CLOUDINARY_URL: 'cloudinary://123456:s3cr3t@todago-demo' }).cloudinary).toEqual({ cloudName: 'todago-demo', apiKey: '123456', apiSecret: 's3cr3t' })
    expect(() => loadConfig({ ...BASE, CLOUDINARY_URL: 'https://example.com' })).toThrow('bad_setting: CLOUDINARY_URL')
  })
})
