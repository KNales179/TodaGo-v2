// Marks a part of a screen for the tour (spec §16). While a tour runs, reports its box on screen on layout and
// every 500 ms (things scroll and sheets slide); gone, hidden (`when` false), scrolled off-screen or on a screen out
// of focus, it reports nothing, so the tour waits for it (the person can scroll to it) or moves on.
import { useIsFocused } from 'expo-router'
import { useCallback, useEffect, useRef, type ComponentRef, type ReactNode } from 'react'
import { Dimensions, View, type StyleProp, type ViewStyle } from 'react-native'
import { onScreen } from './tour.store.ts'
import { register, useTourRunning } from './tour.ts'

const EVERY_MS = 500

export function TourTarget({ id, when = true, children, className, style }: { id: string; when?: boolean; children: ReactNode; className?: string; style?: StyleProp<ViewStyle> }) {
  const ref = useRef<ComponentRef<typeof View>>(null)
  const running = useTourRunning()
  const focused = useIsFocused()
  const on = !!running && when && focused

  const measure = useCallback(() => {
    ref.current?.measureInWindow((x, y, w, h) => {
      const box = { x, y, w, h }
      register(id, onScreen(box, Dimensions.get('window')) ? box : null)
    })
  }, [id])

  useEffect(() => {
    if (!on) return
    measure()
    const timer = setInterval(measure, EVERY_MS)
    return () => {
      clearInterval(timer)
      register(id, null)
    }
  }, [on, id, measure])

  return (
    <View ref={ref} collapsable={false} className={className} style={style} onLayout={on ? measure : undefined}>
      {children}
    </View>
  )
}
