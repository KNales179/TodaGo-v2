// The one map wrapper (spec §14). Stage 4 draws it with react-native-svg from the town pack (offline, Expo Go);
// MapLibre replaces the drawing behind these same props once decision 0001's phone test is done.
import type { LngLat } from '@todago/core'
import { useMemo, useState } from 'react'
import { Pressable, View, type LayoutChangeEvent } from 'react-native'
import Svg, { Circle, G, Path, Polyline, Rect } from 'react-native-svg'
import { ARROW_PIN } from '@todago/config'
import { useTown } from '../../lib/pack/town-store.ts'
import { useColors } from '../../lib/theme.ts'
import { boxAround, fitView, roadsInBox } from './map.logic.ts'

export interface MapLine {
  coords: LngLat[]
  role: 'route' | 'alt' | 'travelled'
}
export interface MapMarker {
  point: LngLat
  kind: 'pickup' | 'dropoff' | 'trike' | 'me'
}
export interface MapViewProps {
  centre: LngLat
  lines?: MapLine[]
  markers?: MapMarker[]
  onPress?: (p: LngLat) => void
  accessibilityLabel?: string
}

const MAX_ROADS = 1500
const PAD = 36

export function MapView({ centre, lines = [], markers = [], onPress, accessibilityLabel }: MapViewProps) {
  const c = useColors()
  const town = useTown()
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const onLayout = (e: LayoutChangeEvent) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })

  const points = useMemo(() => [centre, ...markers.map((m) => m.point), ...lines.flatMap((l) => l.coords)], [centre, markers, lines])
  const view = useMemo(() => (size ? fitView(points, size.w, size.h, PAD) : null), [points, size])
  // Roads are picked for the visible area only, so the whole town is never drawn at once.
  const roads = useMemo(() => {
    if (!town || !view || !size) return []
    const [w, n] = view.unproject([0, 0])
    const [e, s] = view.unproject([size.w, size.h])
    return roadsInBox(town.pack, { w, s, e, n }, MAX_ROADS)
  }, [town, view, size])

  const path = (coords: LngLat[]) => coords.map((p) => view!.project(p).join(',')).join(' ')

  return (
    <View className="flex-1 bg-surface" onLayout={onLayout} accessibilityLabel={accessibilityLabel} accessible={!!accessibilityLabel}>
      {view && size ? (
        <Pressable
          disabled={!onPress}
          onPress={(e) => onPress?.(view.unproject([e.nativeEvent.locationX, e.nativeEvent.locationY]))}
          style={{ flex: 1 }}
        >
          <Svg width={size.w} height={size.h}>
            <G>
              {roads.map((r, i) => (
                <Polyline key={i} points={path(r)} stroke={c.line} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
              ))}
            </G>
            {lines.map((l, i) => (
              <Polyline
                key={`l${i}`}
                points={path(l.coords)}
                stroke={l.role === 'route' ? c.primary : l.role === 'travelled' ? c.accent : c.muted}
                strokeWidth={l.role === 'route' ? 6 : 4}
                strokeDasharray={l.role === 'alt' ? '8 6' : undefined}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
            {markers.map((m, i) => {
              const [x, y] = view.project(m.point)
              if (m.kind === 'me')
                return (
                  <G key={`m${i}`}>
                    <Circle cx={x} cy={y} r={14} fill={c.primary} opacity={0.18} />
                    <Circle cx={x} cy={y} r={7} fill={c.primary} stroke={c.bg} strokeWidth={2} />
                  </G>
                )
              if (m.kind === 'pickup') return <Circle key={`m${i}`} cx={x} cy={y} r={9} fill={c.bg} stroke={c.primary} strokeWidth={4} />
              if (m.kind === 'trike')
                return <Rect key={`m${i}`} x={x - 11} y={y - 11} width={22} height={22} rx={6} fill={c.gold} stroke={c.ink} strokeWidth={2} />
              // Drop-off: the Arrow Pin, its tip on the point.
              return (
                <G key={`m${i}`} transform={`translate(${x - 14}, ${y - 34}) scale(0.28)`}>
                  <Path d={ARROW_PIN.left} fill={c.primary} />
                  <Path d={ARROW_PIN.right} fill={c.accent} />
                </G>
              )
            })}
          </Svg>
        </Pressable>
      ) : null}
    </View>
  )
}
