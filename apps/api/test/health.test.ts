import request from 'supertest'
import { expect, test } from 'vitest'
import { createApp } from '../src/app.ts'

test('GET /health says the API is up', async () => {
  const res = await request(createApp()).get('/health')
  expect(res.status).toBe(200)
  expect(res.body).toEqual({ ok: true, service: 'todago-api', core: '0.1.0' })
})

test('unknown path is a JSON 404', async () => {
  const res = await request(createApp()).get('/nope')
  expect(res.status).toBe(404)
  expect(res.body).toEqual({ error: 'not_found' })
})
