// The app's single session, API and query cache.
import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { createApi } from './api/client.ts'
import { ApiFailure } from './api/http.ts'
import { secureTokenStore } from './api/secure-tokens.ts'
import { createSession, memoryTokenStore } from './api/session.ts'
import { currentDemoFetch, demoAwareStore, isDemo, switchFetch } from './demo/mode.ts'
import { apiBase } from './env.ts'
import { setOnline } from './online.ts'

/** The session answers from the phone demo while it's on (spec §16), and saves nothing then. */
export const session = createSession(demoAwareStore(secureTokenStore, isDemo), switchFetch(fetch, currentDemoFetch), apiBase())
export const api = createApi(session)
/** Always the real server, demo or not: waking it and checking the town pack. */
export const serverApi = createApi(createSession(memoryTokenStore(null), fetch, apiBase()))

/** A dropped connection shows the offline banner; any answer from the server clears it. */
const watchNetwork = (err: unknown) => {
  if (err instanceof ApiFailure && err.code === 'network') setOnline(false)
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: watchNetwork, onSuccess: () => setOnline(true) }),
  mutationCache: new MutationCache({ onError: watchNetwork, onSuccess: () => setOnline(true) }),
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      // A refused request won't succeed on retry; a dropped connection might.
      retry: (n, err) => n < 2 && err instanceof ApiFailure && (err.status === 0 || err.status >= 500),
    },
    mutations: { retry: false },
  },
})

/** Query keys in one place so socket patches and screens agree. */
export const keys = {
  me: ['me'] as const,
  active: ['bookings', 'active'] as const,
  booking: (id: string) => ['bookings', id] as const,
  history: ['bookings', 'history'] as const,
  messages: (id: string) => ['messages', id] as const,
  offers: ['driver', 'offers'] as const,
  driverState: ['driver', 'state'] as const,
  stops: ['driver', 'stops'] as const,
  earnings: (from: string, to: string) => ['driver', 'earnings', from, to] as const,
  invites: ['me', 'invites'] as const,
  trike: (bookingId: string) => ['trike', bookingId] as const,
}
