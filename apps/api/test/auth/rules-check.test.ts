import { describe, expect, it } from 'vitest'
import { Account } from '../../src/modules/accounts/account.model.ts'
import { signAccess } from '../../src/lib/tokens.ts'
import type { Registry } from '../../src/lib/rules.ts'
import { useTestDb } from '../helpers/db.ts'
import { makeTestApp } from '../helpers/app.ts'
import { TEST_CONFIG } from '../helpers/deps.ts'

useTestDb()

const routes = (r: Registry) => {
  r.add({ method: 'get', path: '/t/passenger', rule: ['passenger'], handler: ({ account }) => ({ id: account?.id }) })
  r.add({ method: 'get', path: '/t/driver', rule: ['driver'], handler: () => ({}) })
  r.add({ method: 'get', path: '/t/admin', rule: ['admin'], handler: () => ({}) })
}

async function tokenFor(roles: string[], over: Record<string, unknown> = {}) {
  const a = await Account.create({ email: `${roles.join('-')}-${Math.random()}@mail.com`, passwordHash: 'x', roles, emailVerified: true, ...over })
  return { id: String(a._id), token: await signAccess(TEST_CONFIG, String(a._id), roles as never, new Date('2026-12-14T08:00:00Z')) }
}

describe('rule check', () => {
  const t = () => makeTestApp({}, routes).http

  it('no token gives 401 unauthenticated', async () => expect((await t().get('/t/passenger')).body).toEqual({ error: 'unauthenticated' }))

  it('a bad token gives 401 unauthenticated', async () =>
    expect((await t().get('/t/passenger').set('Authorization', 'Bearer nope')).status).toBe(401))

  it('wrong role gives 403 forbidden', async () => {
    const { token } = await tokenFor(['passenger'])
    const res = await t().get('/t/driver').set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(403)
    expect(res.body.error).toBe('forbidden')
  })

  it('the right role passes and sees its own account', async () => {
    const { id, token } = await tokenFor(['passenger'])
    expect((await t().get('/t/passenger').set('Authorization', `Bearer ${token}`)).body).toEqual({ id })
  })

  it('superAdmin passes an admin rule', async () => {
    const { token } = await tokenFor(['superAdmin'])
    expect((await t().get('/t/admin').set('Authorization', `Bearer ${token}`)).status).toBe(200)
  })

  it('president passes a driver rule', async () => {
    const { token } = await tokenFor(['driver', 'president'])
    expect((await t().get('/t/driver').set('Authorization', `Bearer ${token}`)).status).toBe(200)
  })

  it('roles come from the database, not the token', async () => {
    const { id, token } = await tokenFor(['driver', 'president'])
    await Account.updateOne({ _id: id }, { roles: ['passenger'] })
    expect((await t().get('/t/driver').set('Authorization', `Bearer ${token}`)).status).toBe(403)
  })

  it('unverified passenger gets email_unverified', async () => {
    const { token } = await tokenFor(['passenger'], { emailVerified: false })
    const res = await t().get('/t/passenger').set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(403)
    expect(res.body.error).toBe('email_unverified')
  })

  it('a suspension that ended counts as active, a running one does not', async () => {
    const ended = await tokenFor(['passenger'], { status: 'suspended', suspendedUntil: new Date('2026-12-01') })
    expect((await t().get('/t/passenger').set('Authorization', `Bearer ${ended.token}`)).status).toBe(200)
    const running = await tokenFor(['passenger'], { status: 'suspended', suspendedUntil: new Date('2027-01-01') })
    expect((await t().get('/t/passenger').set('Authorization', `Bearer ${running.token}`)).body.error).toBe('account_suspended')
  })

  it('a banned account is refused even with a valid token', async () => {
    const { token } = await tokenFor(['passenger'], { status: 'banned' })
    const res = await t().get('/t/passenger').set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(403)
    expect(res.body.error).toBe('account_banned')
  })
})
