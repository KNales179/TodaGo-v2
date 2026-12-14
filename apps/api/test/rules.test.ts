import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { createApp } from '../src/app.ts'
import { assertAllRuled, Registry } from '../src/lib/rules.ts'
import { testDeps } from './helpers/deps.ts'

function withRoutes(add: (r: Registry) => void) {
  const deps = testDeps()
  const { app, registry } = createApp(deps, add)
  return { app, registry }
}

describe('rule registry', () => {
  it('an unruled route stops startup', () => {
    const { app, registry } = withRoutes(() => {})
    app.get('/v1/raw', (_req, res) => res.json({}))
    expect(() => assertAllRuled(app, registry)).toThrow('unruled_route: GET /v1/raw')
  })

  it('the real app passes the check', () => {
    const { app, registry } = withRoutes(() => {})
    expect(() => assertAllRuled(app, registry)).not.toThrow()
  })

  it('a def without a rule is refused', () =>
    expect(() => new Registry().add({ method: 'get', path: '/v1/x', rule: undefined as never, handler: () => ({}) })).toThrow('unruled_route: GET /v1/x'))

  it('body is validated', async () => {
    const { app } = withRoutes((r) => r.add({ method: 'post', path: '/v1/n', rule: 'public', body: z.object({ n: z.number() }), handler: ({ body }) => body }))
    const res = await request(app).post('/v1/n').send({ n: 'x' })
    expect(res.status).toBe(400)
    expect(res.body.error).toBe('validation_failed')
    expect(res.body.issues[0].path).toBe('n')
    expect((await request(app).post('/v1/n').send({ n: 2 })).body).toEqual({ n: 2 })
  })

  it('bad JSON gives invalid_json', async () => {
    const { app } = withRoutes((r) => r.add({ method: 'post', path: '/v1/n', rule: 'public', handler: () => ({}) }))
    const res = await request(app).post('/v1/n').set('Content-Type', 'application/json').send('{bad')
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'invalid_json' })
  })

  it('thrown errors become 500 internal without a stack', async () => {
    const { app } = withRoutes((r) =>
      r.add({ method: 'get', path: '/v1/boom', rule: 'public', handler: () => {
        throw new Error('secret detail')
      } }),
    )
    const res = await request(app).get('/v1/boom')
    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'internal' })
  })

  it('a protected route without a token is 401', async () => {
    const { app } = withRoutes((r) => r.add({ method: 'get', path: '/v1/p', rule: ['passenger'], handler: () => ({}) }))
    expect((await request(app).get('/v1/p')).body).toEqual({ error: 'unauthenticated' })
  })

  it('CORS allows any origin when none are listed, and answers preflight', async () => {
    const { app } = withRoutes(() => {})
    const res = await request(app).options('/health').set('Origin', 'https://admin.test')
    expect(res.status).toBe(204)
    expect(res.headers['access-control-allow-origin']).toBe('https://admin.test')
  })
})
