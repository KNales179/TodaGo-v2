// The live connection (spec §14): socket.io with the access token, events handed to the app, and driver fixes sent with an ack.
import type { BookingOut, FixBody, InviteOut, MessageOut, OfferOut } from '@todago/contracts'
import type { LngLat } from '@todago/core'
import { io, type Socket } from 'socket.io-client'

export interface LiveHandlers {
  rideUpdated(b: BookingOut): void
  offer(o: OfferOut): void
  offerWithdrawn(bookingId: string): void
  chatMessage(m: MessageOut): void
  driverLocation(bookingId: string, point: LngLat): void
  invite(i: InviteOut): void
  /** After every (re)connect: re-read what may have changed while away. */
  connected(): void
  disconnected(): void
  /** The server refused the token (it expired while the socket was away): refresh, then call reconnect(). */
  authRefused(): void
}

export interface Live {
  close(): void
  reconnect(): void
  /** True when the server acknowledged the fix within 3 s. */
  sendFix(fix: FixBody): Promise<boolean>
}

const ACK_MS = 3000

/** socket.io calls this on every (re)connect, so a refreshed token is used without rebuilding the socket. */
export const liveAuth = (getToken: () => string | null) => (cb: (data: { token: string | null }) => void) => cb({ token: getToken() })

/** The server's middleware refusing an expired or missing token; socket.io won't retry that by itself. */
export const isAuthRefused = (err: Error) => err.message === 'unauthenticated'

export function connectLive(url: string, getToken: () => string | null, h: LiveHandlers): Live {
  const socket: Socket = io(url, { auth: liveAuth(getToken), transports: ['websocket'], reconnectionDelayMax: 10_000 })
  socket.on('connect', () => h.connected())
  socket.on('connect_error', (err: Error) => {
    if (isAuthRefused(err)) h.authRefused()
  })
  socket.on('disconnect', () => h.disconnected())
  socket.on('ride:updated', (b: BookingOut) => h.rideUpdated(b))
  socket.on('ride:offer', (o: OfferOut) => h.offer(o))
  socket.on('ride:offer_withdrawn', (p: { bookingId: string }) => h.offerWithdrawn(p.bookingId))
  socket.on('chat:message', (m: MessageOut) => h.chatMessage(m))
  socket.on('ride:driver_location', (p: { bookingId: string; point: LngLat }) => h.driverLocation(p.bookingId, p.point))
  socket.on('toda:invite', (i: InviteOut) => h.invite(i))
  return {
    close: () => void socket.disconnect(),
    reconnect: () => void socket.connect(),
    sendFix(fix) {
      if (!socket.connected) return Promise.resolve(false)
      return new Promise((resolve) => {
        socket.timeout(ACK_MS).emit('driver:location', fix, (err: Error | null, res?: { ok?: boolean }) => resolve(!err && !!res?.ok))
      })
    },
  }
}
