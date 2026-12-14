// While the driver is online, sends GPS fixes (spec §14): over the socket with an ack, else by HTTP. Foreground only.
import type { LngLat } from '@todago/core'
import * as Location from 'expo-location'
import { useEffect, useRef, useState } from 'react'
import { api } from '../../lib/app.ts'
import { useLive } from '../../lib/live/LiveProvider.tsx'
import { FIX_EVERY_MS, FixGate } from './fix-sender.logic.ts'

export function useFixSender(online: boolean): { last: LngLat | null; denied: boolean } {
  const { live } = useLive()
  const liveRef = useRef(live)
  liveRef.current = live
  const [last, setLast] = useState<LngLat | null>(null)
  const [denied, setDenied] = useState(false)

  useEffect(() => {
    if (!online) return
    let sub: Location.LocationSubscription | null = null
    let stopped = false
    const gate = new FixGate()
    void (async () => {
      const perm = await Location.requestForegroundPermissionsAsync()
      if (!perm.granted) return setDenied(true)
      setDenied(false)
      sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: FIX_EVERY_MS, distanceInterval: 0 }, (pos) => {
        const point: LngLat = [pos.coords.longitude, pos.coords.latitude]
        const fix = { point, accuracyM: pos.coords.accuracy ?? 9999, at: pos.timestamp || Date.now() }
        if (!gate.accept(fix)) return
        setLast(point)
        const body = { point, accuracyM: Math.min(fix.accuracyM, 5000) }
        void (async () => {
          const acked = (await liveRef.current?.sendFix(body)) ?? false
          if (!acked) await api.fix(body).catch(() => undefined)
        })()
      })
      if (stopped) sub.remove()
    })()
    return () => {
      stopped = true
      sub?.remove()
    }
  }, [online])

  return { last, denied }
}
