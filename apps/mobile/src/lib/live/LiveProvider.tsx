// Keeps the socket connected while signed in, and turns its events into cache updates (spec §14).
import type { BookingOut, MessageOut, OfferOut } from '@todago/contracts'
import type { LngLat } from '@todago/core'
import { focusManager } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { AppState } from 'react-native'
import { api, keys, queryClient, session } from '../app.ts'
import { connectDemoLive } from '../demo/live.ts'
import { demoServer, useDemo } from '../demo/mode.ts'
import { apiBase } from '../env.ts'
import { registerPush } from '../push.ts'
import { appendMessage, dropOffer, mergeOffers, newerBooking, upsertActive } from './patches.ts'
import { connectLive, type Live, type LiveHandlers } from './socket.ts'

interface LiveCtx {
  live: Live | null
  connected: boolean
}
const Ctx = createContext<LiveCtx>({ live: null, connected: false })
export const useLive = () => useContext(Ctx)

export function applyRide(b: BookingOut) {
  queryClient.setQueryData<{ booking: BookingOut }>(keys.booking(b.id), (old) => ({ booking: newerBooking(old?.booking, b) }))
  queryClient.setQueryData<{ items: BookingOut[] }>(keys.active, (old) => ({ items: upsertActive(old?.items, b) }))
}

export function LiveProvider({ children }: { children: ReactNode }) {
  const token = useSyncExternalStore(session.subscribe, () => session.current()?.accessToken ?? null)
  const demo = useDemo()
  const [state, setState] = useState<LiveCtx>({ live: null, connected: false })

  // Coming back to the app counts as focus: React Query re-reads stale data (and so refreshes an expired token).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => focusManager.setFocused(s === 'active'))
    return () => sub.remove()
  }, [])

  useEffect(() => {
    if (!token) return
    // In the phone demo the demo server's events stand in for the socket (spec §16), and push isn't asked for.
    const server = demoServer()
    if (!server) void registerPush()
    const handlers: LiveHandlers = {
      rideUpdated: (b) => {
        applyRide(b)
        void queryClient.invalidateQueries({ queryKey: keys.stops })
        void queryClient.invalidateQueries({ queryKey: keys.driverState })
      },
      offer: (o: OfferOut) => {
        queryClient.setQueryData<{ items: OfferOut[] }>(keys.offers, (old) => ({ items: mergeOffers(old?.items, o) }))
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
      },
      offerWithdrawn: (id) => queryClient.setQueryData<{ items: OfferOut[] }>(keys.offers, (old) => ({ items: dropOffer(old?.items, id) })),
      chatMessage: (m: MessageOut) => queryClient.setQueryData<{ items: MessageOut[] }>(keys.messages(m.bookingId), (old) => ({ items: appendMessage(old?.items, m) })),
      driverLocation: (bookingId: string, point: LngLat) => queryClient.setQueryData(keys.trike(bookingId), point),
      invite: () => void queryClient.invalidateQueries({ queryKey: keys.invites }),
      connected: () => {
        setState({ live, connected: true })
        // Whatever changed while away: re-read the rides and offers.
        void queryClient.invalidateQueries({ queryKey: ['bookings'] })
        void queryClient.invalidateQueries({ queryKey: ['driver'] })
      },
      disconnected: () => setState({ live, connected: false }),
      authRefused: () => {
        // Any signed-in call refreshes an expired token. A new token re-runs this effect (a new socket);
        // the same token means it was fine after all, so just try again.
        void api
          .me()
          .then(() => {
            if (session.current()?.accessToken === token) live.reconnect()
          })
          .catch(() => undefined)
      },
    }
    const live = server ? connectDemoLive(server, handlers) : connectLive(apiBase(), () => session.current()?.accessToken ?? null, handlers)
    setState({ live, connected: false })
    return () => {
      live.close()
      setState({ live: null, connected: false })
    }
  }, [token, demo])

  return <Ctx.Provider value={state}>{children}</Ctx.Provider>
}

/** Fetches the ride once and keeps it current from the socket. */
export const rideQuery = (id: string) => ({ queryKey: keys.booking(id), queryFn: () => api.booking(id) })
