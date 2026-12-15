// Live connection (spec §12): Socket.IO with the same login check as HTTP. Each socket joins its account room
// and a room per role it holds (a president also hears driver news, a super admin admin news).
import type { Role } from '@todago/contracts'
import type http from 'node:http'
import { Server } from 'socket.io'
import type { AppDeps, Realtime } from '../deps.ts'
import { effectiveRoles } from '../lib/auth-check.ts'
import { ApiError } from '../lib/errors.ts'
import { verifyAccess } from '../lib/tokens.ts'
import { FixBody } from '@todago/contracts'
import { ZodError } from 'zod'
import { Account, assertActive, type AccountDoc } from '../modules/accounts/account.model.ts'
import { recordFix } from '../modules/drivers/drivers.service.ts'

const accountRoom = (id: string) => `account:${id}`
const roleRoom = (role: Role) => `role:${role}`

export function attachRealtime(server: http.Server, deps: AppDeps): Realtime {
  const origins = deps.config.corsOrigins
  const io = new Server(server, { cors: { origin: origins.length ? origins : true }, serveClient: false })

  io.use(async (socket, next) => {
    try {
      const token = (socket.handshake.auth as { token?: unknown })?.token
      const claims = typeof token === 'string' ? await verifyAccess(deps.config, token, deps.now()) : null
      const account = claims ? await Account.findById(claims.sub).lean<AccountDoc>() : null
      if (!account) return next(new Error('unauthenticated'))
      assertActive(account, deps.now())
      socket.data.accountId = String(account._id)
      socket.data.roles = [...effectiveRoles(account.roles)]
      next()
    } catch (err) {
      next(new Error(err instanceof ApiError ? err.code : 'unauthenticated'))
    }
  })

  // Live sockets per account, so a push is sent only to phones that aren't connected.
  const liveCount = new Map<string, number>()
  io.on('connection', (socket) => {
    const id = socket.data.accountId as string
    void socket.join([accountRoom(id), ...(socket.data.roles as Role[]).map(roleRoom)])
    liveCount.set(id, (liveCount.get(id) ?? 0) + 1)
    // A driver's GPS fix (spec §13); same service and checks as POST /v1/driver/location.
    socket.on('driver:location', async (data: unknown, ack?: (res: unknown) => void) => {
      const reply = typeof ack === 'function' ? ack : () => {}
      try {
        if (!(socket.data.roles as Role[]).includes('driver')) return reply({ error: 'forbidden' })
        const account = await Account.findById(id).lean<AccountDoc>()
        if (!account) return reply({ error: 'unauthenticated' })
        assertActive(account, deps.now())
        reply({ ok: true, ...(await recordFix(deps, id, FixBody.parse(data))) })
      } catch (err) {
        reply({ error: err instanceof ZodError ? 'validation_failed' : err instanceof ApiError ? err.code : 'internal' })
      }
    })
    socket.on('disconnect', () => {
      const left = (liveCount.get(id) ?? 1) - 1
      if (left > 0) liveCount.set(id, left)
      else liveCount.delete(id)
    })
  })

  return {
    emitToAccount: (id, event, data) => void io.to(accountRoom(id)).emit(event, data),
    emitToRole: (role, event, data) => void io.to(roleRoom(role)).emit(event, data),
    disconnectAccount: (id) => void io.in(accountRoom(id)).disconnectSockets(true),
    disconnectAll: () => void io.disconnectSockets(true),
    isConnected: (id) => liveCount.has(id),
    close: () => new Promise<void>((resolve) => void io.close(() => resolve())),
  }
}
