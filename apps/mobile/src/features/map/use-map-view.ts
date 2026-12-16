// What both map hosts share: the view from the props, the theme and the saved tilt.
import type { LngLat, MapLine, MapMarker } from '@todago/map-page/protocol'
import { useMemo, useSyncExternalStore } from 'react'
import { getPrefs, subscribePrefs } from '../../lib/prefs.ts'
import { useMode } from '../../lib/theme.ts'
import { viewState } from './map-host.logic.ts'

export type { MapLine, MapMarker }

export interface MapViewProps {
  centre: LngLat
  lines?: MapLine[]
  markers?: MapMarker[]
  onPress?: (p: LngLat) => void
  accessibilityLabel?: string
}

export function useMapView({ centre, lines, markers }: MapViewProps) {
  const mode = useMode()
  const tilt = useSyncExternalStore(subscribePrefs, () => getPrefs().mapTilt)
  const view = useMemo(() => viewState({ centre, lines, markers }, mode, tilt), [centre, lines, markers, mode, tilt])
  return { view, tilt }
}
