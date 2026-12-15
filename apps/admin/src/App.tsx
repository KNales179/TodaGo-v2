// The site: the intro and wake-up call first, then the session and the pages (spec §15).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BrowserRouter } from 'react-router'
import { ApiContext, AuthProvider } from './app/context.tsx'
import { SiteRoutes } from './app/router.tsx'
import { Intro } from './components/Intro.tsx'
import { createApi } from './lib/api/client.ts'
import { createSession, sessionTokenStore } from './lib/api/session.ts'
import { apiBase } from './lib/env.ts'
import { INTRO_MS, INTRO_SEEN_KEY, wakeStep, type WakeState } from './lib/intro.logic.ts'

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** Plays the intro once per tab while /health wakes the server; opens anyway after 60 s, marked offline. */
export function useWake(health: () => Promise<unknown>) {
  const skipIntro = useRef(reducedMotion() || sessionStorage.getItem(INTRO_SEEN_KEY) === '1').current
  const [s, setS] = useState<WakeState>(() => ({ startedAt: Date.now(), answeredAt: null, introDoneAt: skipIntro ? Date.now() : null }))
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    let live = true
    const ask = (): void =>
      void health().then(
        () => live && setS((x) => ({ ...x, answeredAt: Date.now() })),
        // A sleeping Render server may refuse at first; keep asking every 3 s until the 60 s are up.
        () => live && setTimeout(ask, 3000),
      )
    ask()
    const intro = skipIntro ? null : setTimeout(() => setS((x) => ({ ...x, introDoneAt: x.introDoneAt ?? Date.now() })), INTRO_MS)
    return () => {
      live = false
      if (intro) clearTimeout(intro)
    }
  }, [health, skipIntro])

  const step = wakeStep(s, now)
  const settled = step === 'done' || step === 'offline'
  // The clock only ticks while the intro is up; once the site opens nothing re-renders on a timer (leaving
  // offline happens when /health answers, which sets state by itself).
  useEffect(() => {
    if (settled) return
    const tick = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(tick)
  }, [settled])
  useEffect(() => {
    if (step === 'done' || step === 'offline') sessionStorage.setItem(INTRO_SEEN_KEY, '1')
  }, [step])
  const skip = () => setS((x) => ({ ...x, introDoneAt: x.introDoneAt ?? Date.now() }))
  return { step, skip }
}

export function App() {
  const { api, session, qc } = useMemo(() => {
    const session = createSession(sessionTokenStore(), (...a) => fetch(...a), apiBase())
    return { session, api: createApi(session), qc: new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true } } }) }
  }, [])
  const { step, skip } = useWake(api.health)

  if (step !== 'done' && step !== 'offline') return <Intro onSkip={skip} idle={step !== 'intro'} waking={step === 'idle_waking'} />
  return (
    <QueryClientProvider client={qc}>
      <ApiContext.Provider value={api}>
        <AuthProvider api={api} session={session} offline={step === 'offline'}>
          <BrowserRouter>
            <SiteRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ApiContext.Provider>
    </QueryClientProvider>
  )
}
