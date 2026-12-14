import type { AddressInfo } from 'node:net'
import type http from 'node:http'
import { io, type Socket } from 'socket.io-client'
import { afterEach, describe, expect, it } from 'vitest'
import { start } from '../../src/server.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { useTestDb } from '../helpers/db.ts'
import { testDeps } from '../helpers/deps.ts'

useTestDb()

const open: { server: http.Server; deps: ReturnType<typeof testDeps>; sockets: Socket[] }[] = []

async function live() {
  const deps = testDeps()
  const server = await start(deps, 0, { sweepMs: 0 })
  const entry = { server, deps, sockets: [] as Socket[] }
  open.push(entry)
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const connect = (token?: string) => {
    const s = io(url, { auth: token ? { token } : {}, transports: ['websocket'], reconnection: false, forceNew: true })
    entry.sockets.push(s)
    return s
  }
  return { deps, url, connect }
}

afterEach(async () => {
  for (const e of open.splice(0)) {
    for (const s of e.sockets) s.close()
    await e.deps.realtime?.close()
    await new Promise((r) => e.server.close(r))
  }
})

const refusal = (s: Socket) => new Promise<string>((resolve) => s.once('connect_error', (err) => resolve(err.message)))
const connected = (s: Socket) => new Promise<void>((resolve, reject) => {
  s.once('connect', () => resolve())
  s.once('connect_error', reject)
})
const next = <T>(s: Socket, event: string) => new Promise<T>((resolve) => s.once(event, resolve))

describe('server start', () => {
  it('serves /health over a real port', async () => {
    const { url } = await live()
    const res = await fetch(`${url}/health`)
    expect(res.status).toBe(200)
    expect(((await res.json()) as { ok: boolean }).ok).toBe(true)
  })
})

describe('live connection', () => {
  it('no token is refused with unauthenticated', async () => {
    const { connect } = await live()
    expect(await refusal(connect())).toBe('unauthenticated')
  })

  it('a bad token is refused with unauthenticated', async () => {
    const { connect } = await live()
    expect(await refusal(connect('not-a-token'))).toBe('unauthenticated')
  })

  it('valid token connects and receives emitToAccount', async () => {
    const { deps, connect } = await live()
    const p = await seedAccount(deps, 'passenger')
    const s = connect(p.token)
    await connected(s)
    const got = next<{ hi: number }>(s, 'ping:test')
    deps.realtime!.emitToAccount(p.id, 'ping:test', { hi: 1 })
    expect(await got).toEqual({ hi: 1 })
  })

  it('role room receives emitToRole("driver"), and a president hears driver news', async () => {
    const { deps, connect } = await live()
    const d = await seedAccount(deps, 'driver')
    const pres = await seedAccount(deps, 'president')
    const p = await seedAccount(deps, 'passenger')
    const [ds, ps, pas] = [connect(d.token), connect(pres.token), connect(p.token)]
    await Promise.all([connected(ds), connected(ps), connected(pas)])
    let passengerHeard = false
    pas.on('drivers:news', () => (passengerHeard = true))
    const both = Promise.all([next(ds, 'drivers:news'), next(ps, 'drivers:news')])
    deps.realtime!.emitToRole('driver', 'drivers:news', { n: 1 })
    expect(await both).toEqual([{ n: 1 }, { n: 1 }])
    expect(passengerHeard).toBe(false)
  })

  it('banned account is refused', async () => {
    const { deps, connect } = await live()
    const p = await seedAccount(deps, 'passenger')
    const { Account } = await import('../../src/modules/accounts/account.model.ts')
    await Account.updateOne({ _id: p.id }, { status: 'banned' })
    expect(await refusal(connect(p.token))).toBe('account_banned')
  })

  it('banning disconnects the socket', async () => {
    const { deps, url, connect } = await live()
    const admin = await seedAccount(deps, 'admin')
    const p = await seedAccount(deps, 'passenger')
    const s = connect(p.token)
    await connected(s)
    const gone = next(s, 'disconnect')
    const res = await fetch(`${url}/v1/admin/accounts/${p.id}/status`, {
      method: 'POST',
      headers: { ...admin.auth, 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'banned', reason: 'Fake bookings' }),
    })
    expect(res.status).toBe(200)
    await expect(Promise.race([gone, new Promise((_, rej) => setTimeout(() => rej(new Error('still connected')), 2000))])).resolves.toBeDefined()
  })
})
