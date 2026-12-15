// The phone's position for the passenger's pickup (spec §14). Foreground only. In a demo it is the pretend
// position (spec §16): the phone demo never asks for the real one.
import type { LngLat } from '@todago/core'
import * as Location from 'expo-location'
import { useEffect, useState } from 'react'
import { DEMO_HOME } from './demo/world.ts'
import { useDemoKind, usePretend } from './pretend.ts'

export type LocStatus = 'locating' | 'ready' | 'denied' | 'unavailable'

export function useMyLocation(): { point: LngLat | null; status: LocStatus } {
  const demo = useDemoKind()
  const pretend = usePretend(DEMO_HOME.point)
  const ask = demo !== 'phone'
  const [state, setState] = useState<{ point: LngLat | null; status: LocStatus }>({ point: null, status: 'locating' })
  useEffect(() => {
    if (!ask) return
    let live = true
    void (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync()
        if (!perm.granted) return live && setState({ point: null, status: 'denied' })
        const last = await Location.getLastKnownPositionAsync()
        if (last && live) setState({ point: [last.coords.longitude, last.coords.latitude], status: 'ready' })
        const now = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
        if (live) setState({ point: [now.coords.longitude, now.coords.latitude], status: 'ready' })
      } catch {
        if (live) setState((s) => (s.point ? s : { point: null, status: 'unavailable' }))
      }
    })()
    return () => void (live = false)
  }, [ask])
  if (!demo) return state
  // A demo person is always somewhere in Lucena, even with the location turned off.
  return { point: pretend(state.point), status: 'ready' }
}
