// The phone's position for the passenger's pickup (spec §14). Foreground only.
import type { LngLat } from '@todago/core'
import * as Location from 'expo-location'
import { useEffect, useState } from 'react'

export type LocStatus = 'locating' | 'ready' | 'denied' | 'unavailable'

export function useMyLocation(): { point: LngLat | null; status: LocStatus } {
  const [state, setState] = useState<{ point: LngLat | null; status: LocStatus }>({ point: null, status: 'locating' })
  useEffect(() => {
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
  }, [])
  return state
}
