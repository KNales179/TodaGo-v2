import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app.ts'
import { testDeps } from './helpers/deps.ts'

describe('GET /health', () => {
  const { app } = createApp(testDeps())
  it('answers ok with the core version', async () => {
    const res = await request(app).get('/health')
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ ok: true, service: 'todago-api' })
    expect(typeof res.body.core).toBe('string')
  })
  it('unknown routes give JSON 404', async () => {
    const res = await request(app).get('/nope')
    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'not_found' })
  })
})
