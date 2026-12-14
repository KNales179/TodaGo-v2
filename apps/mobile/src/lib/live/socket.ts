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
}

export interface Live {
  close(): void
  /** True when the server acknowledged the fix within 3 s. */
  sendFix(fix: FixBody): Promise<boolean>
}

const ACK_MS = 3000

export function connectLive(url: string, token: string, h: LiveHandlers): Live {
  const socket: Socket = io(url, { auth: { token }, transports: ['websocket'], reconnectionDelayMax: 10_000 })
  socket.on('connect', () => h.connected())
  socket.on('disconnect', () => h.disconnected())
  socket.on('ride:updated', (b: BookingOut) => h.rideUpdated(b))
  socket.on('ride:offer', (o: OfferOut) => h.offer(o))
  socket.on('ride:offer_withdrawn', (p: { bookingId: string }) => h.offerWithdrawn(p.bookingId))
  socket.on('chat:message', (m: MessageOut) => h.chatMessage(m))
  socket.on('ride:driver_location', (p: { bookingId: string; point: LngLat }) => h.driverLocation(p.bookingId, p.point))
  socket.on('toda:invite', (i: InviteOut) => h.invite(i))
  return {
    close: () => void socket.disconnect(),
    sendFix(fix) {
      if (!socket.connected) return Promise.resolve(false)
      return new Promise((resolve) => {
        socket.timeout(ACK_MS).emit('driver:location', fix, (err: Error | null, res?: { ok?: boolean }) => resolve(!err && !!res?.ok))
      })
    },
  }
}
