// A stand-in live connection for the demo (spec §16): the demo server's events, as the socket would deliver them.
import type { BookingOut, InviteOut, MessageOut, OfferOut } from '@todago/contracts'
import type { LngLat } from '@todago/core'
import type { Live, LiveHandlers } from '../live/socket.ts'
import type { DemoServer } from './server.ts'

export function connectDemoLive(server: DemoServer, h: LiveHandlers): Live {
  const off = server.on((event, data) => {
    if (event === 'ride:updated') h.rideUpdated(data as BookingOut)
    else if (event === 'ride:offer') h.offer(data as OfferOut)
    else if (event === 'ride:offer_withdrawn') h.offerWithdrawn((data as { bookingId: string }).bookingId)
    else if (event === 'chat:message') h.chatMessage(data as MessageOut)
    else if (event === 'ride:driver_location') h.driverLocation((data as { bookingId: string }).bookingId, (data as { point: LngLat }).point)
    else if (event === 'toda:invite') h.invite(data as InviteOut)
  })
  queueMicrotask(() => h.connected())
  return {
    close: off,
    reconnect: () => queueMicrotask(() => h.connected()),
    sendFix: async (fix) => (await server.handle('POST', '/v1/driver/location', fix)).status < 400,
  }
}
