// A real listening server with Socket.IO clients, for tests that check live events.
import type { AddressInfo } from 'node:net'
import type http from 'node:http'
import { io, type Socket } from 'socket.io-client'
import request from 'supertest'
import { afterEach } from 'vitest'
import { start } from '../../src/server.ts'
import { testDeps } from './deps.ts'

const open: { server: http.Server; deps: ReturnType<typeof testDeps>; sockets: Socket[] }[] = []

/** Call once per test file: closes every server and socket opened by `live()` after each test. */
export function useLive(): void {
  afterEach(async () => {
    for (const e of open.splice(0)) {
      for (const s of e.sockets) s.close()
      await e.deps.realtime?.close()
      await new Promise((r) => e.server.close(r))
    }
  })
}

export async function live() {
  const deps = testDeps()
  const server = await start(deps, 0, { sweepMs: 0 }) // tests run the sweep themselves, with a moved clock
  const entry = { server, deps, sockets: [] as Socket[] }
  open.push(entry)
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  /** A connected socket for this access token. */
  const connect = async (token: string) => {
    const s = io(url, { auth: { token }, transports: ['websocket'], reconnection: false, forceNew: true })
    entry.sockets.push(s)
    await new Promise<void>((resolve, reject) => {
      s.once('connect', () => resolve())
      s.once('connect_error', reject)
    })
    return s
  }
  return { deps, url, http: request(url), connect }
}

/** Resolves with the next `event` payload on `s`. */
export const next = <T = unknown>(s: Socket, event: string, ms = 3000) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no ${event} within ${ms} ms`)), ms)
    s.once(event, (data: T) => {
      clearTimeout(timer)
      resolve(data)
    })
  })

/** Every `event` payload on `s` from now on. */
export function collect<T = unknown>(s: Socket, event: string): T[] {
  const got: T[] = []
  s.on(event, (data: T) => void got.push(data))
  return got
}

export const emitAck = <T = unknown>(s: Socket, event: string, data: unknown) => new Promise<T>((resolve) => s.emit(event, data, resolve))
