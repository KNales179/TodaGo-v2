// Keeps the socket connected while signed in, and turns its events into cache updates (spec §14).
import type { BookingOut, MessageOut, OfferOut } from '@todago/contracts'
import type { LngLat } from '@todago/core'
import * as Haptics from 'expo-haptics'
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { api, keys, queryClient, session } from '../app.ts'
import { apiBase } from '../env.ts'
import { registerPush } from '../push.ts'
import { appendMessage, dropOffer, mergeOffers, newerBooking, upsertActive } from './patches.ts'
import { connectLive, type Live } from './socket.ts'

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
  const [state, setState] = useState<LiveCtx>({ live: null, connected: false })

  useEffect(() => {
    if (!token) return
    void registerPush()
    const live = connectLive(apiBase(), token, {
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
    })
    setState({ live, connected: false })
    return () => {
      live.close()
      setState({ live: null, connected: false })
    }
  }, [token])

  return <Ctx.Provider value={state}>{children}</Ctx.Provider>
}

/** Fetches the ride once and keeps it current from the socket. */
export const rideQuery = (id: string) => ({ queryKey: keys.booking(id), queryFn: () => api.booking(id) })
