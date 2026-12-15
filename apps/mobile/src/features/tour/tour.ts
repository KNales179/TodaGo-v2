// The app's phone tour (spec §16): one store, with "seen" kept in prefs.
import { useSyncExternalStore } from 'react'
import { getPrefs, setPrefs } from '../../lib/prefs.ts'
import { createTourStore, type TourName, type TourView } from './tour.store.ts'

const store = createTourStore({
  seen: (n) => getPrefs().toursSeen.includes(n),
  markSeen: (n) => {
    const seen = getPrefs().toursSeen
    if (!seen.includes(n)) void setPrefs({ toursSeen: [...seen, n] })
  },
})

export const startTour = (n: TourName) => store.start(n)
export const startTourIfNew = (n: TourName) => store.startIfNew(n)
export const endTour = (seen: boolean) => store.end(seen)
export const nextStep = () => store.next()
export const register = store.register
export const useTour = (): TourView | null => useSyncExternalStore(store.subscribe, store.view)
export const useTourRunning = (): TourName | null => useSyncExternalStore(store.subscribe, store.running)
