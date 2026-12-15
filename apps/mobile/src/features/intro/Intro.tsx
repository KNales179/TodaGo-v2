// "Drop & ripple" (locked brand motion, spec §14). Timeline, in ms from the start:
//   0–420     the pin falls from above (ease-in)
//   420–700   it squashes on landing (scaleY 0.82, scaleX 1.12), then bounces back with a little overshoot
//   520–820   the arrow pops in (0 → 1.15 → 1)
//   600–1300  a ripple ring spreads from the pin's tip and fades
//   800–1250  the letters of TODA-GO rise one after another (40 ms apart)
//   1700      done
// After that, while the server wakes, the pin floats (±6 px, 1.6 s) over a breathing shadow.
// A tap skips; reduced motion skips it entirely.
import { ARROW_PIN } from '@todago/config'
import { useEffect, type ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Path, Polygon } from 'react-native-svg'
import { Txt } from '../../components/ui/index.ts'
import { useColors, useT } from '../../lib/theme.ts'

export const INTRO_MS = 1700
const PIN = 112
const WORD = 'TODA-GO'.split('')

function Letter({ ch, i, play }: { ch: string; i: number; play: boolean }) {
  const y = useSharedValue(play ? 16 : 0)
  const o = useSharedValue(play ? 0 : 1)
  useEffect(() => {
    if (!play) return
    y.value = withDelay(800 + i * 40, withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) }))
    o.value = withDelay(800 + i * 40, withTiming(1, { duration: 260 }))
  }, [play, i, y, o])
  const style = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: y.value }] }))
  return (
    <Animated.View style={style}>
      <Txt size="heading" tone="primary">
        {ch}
      </Txt>
    </Animated.View>
  )
}

export function Intro({ onDone, waking, idle, demo }: { onDone: () => void; waking: boolean; idle: boolean; demo?: ReactNode }) {
  const c = useColors()
  const t = useT()
  const reduced = useReducedMotion()
  const play = !reduced

  const drop = useSharedValue(play ? -260 : 0)
  const sx = useSharedValue(1)
  const sy = useSharedValue(1)
  const arrow = useSharedValue(play ? 0 : 1)
  const ring = useSharedValue(0)
  const float = useSharedValue(0)

  useEffect(() => {
    if (!play) {
      onDone()
      return
    }
    drop.value = withTiming(0, { duration: 420, easing: Easing.in(Easing.quad) })
    sy.value = withDelay(420, withSequence(withTiming(0.82, { duration: 90 }), withSpring(1, { damping: 6, stiffness: 220 })))
    sx.value = withDelay(420, withSequence(withTiming(1.12, { duration: 90 }), withSpring(1, { damping: 6, stiffness: 220 })))
    arrow.value = withDelay(520, withSequence(withTiming(1.15, { duration: 180 }), withTiming(1, { duration: 120 })))
    ring.value = withDelay(600, withTiming(1, { duration: 700, easing: Easing.out(Easing.quad) }))
    const done = setTimeout(onDone, INTRO_MS)
    return () => clearTimeout(done)
    // The intro plays once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (idle && play) float.value = withRepeat(withSequence(withTiming(-6, { duration: 800 }), withTiming(0, { duration: 800 })), -1)
  }, [idle, play, float])

  const pinStyle = useAnimatedStyle(() => ({ transform: [{ translateY: drop.value + float.value }, { scaleX: sx.value }, { scaleY: sy.value }] }))
  const arrowStyle = useAnimatedStyle(() => ({ transform: [{ scale: arrow.value }] }))
  const ringStyle = useAnimatedStyle(() => ({ opacity: 0.5 * (1 - ring.value), transform: [{ scale: 0.2 + 2.2 * ring.value }] }))
  const shadowStyle = useAnimatedStyle(() => ({ opacity: 0.18 + float.value * 0.015, transform: [{ scaleX: 1 + float.value * 0.03 }] }))

  return (
    <View className="flex-1 bg-bg">
      <Pressable testID="intro" accessibilityRole="button" accessibilityLabel={t('app.skip')} onPress={onDone} className="flex-1 items-center justify-center">
      <View style={{ width: PIN, height: PIN * 1.2 + 24 }} className="items-center">
        <Animated.View style={[ringStyle, { position: 'absolute', bottom: 8, width: PIN, height: PIN * 0.35, borderRadius: PIN, borderWidth: 3, borderColor: c.primary }]} />
        <Animated.View style={[shadowStyle, { position: 'absolute', bottom: 12, width: PIN * 0.45, height: 10, borderRadius: 10, backgroundColor: c.ink }]} />
        <Animated.View style={[pinStyle, { width: PIN, height: PIN * 1.2, transformOrigin: 'bottom' }]}>
          <Svg viewBox={ARROW_PIN.viewBox} width={PIN} height={PIN * 1.2}>
            <Path d={ARROW_PIN.left} fill={c.primary} />
            <Path d={ARROW_PIN.right} fill={c.accent} />
          </Svg>
          <Animated.View style={[arrowStyle, { position: 'absolute', inset: 0 }]}>
            <Svg viewBox={ARROW_PIN.viewBox} width={PIN} height={PIN * 1.2}>
              <Polygon points={ARROW_PIN.arrow} fill={c.bg} />
            </Svg>
          </Animated.View>
        </Animated.View>
      </View>
      <View className="mt-4 flex-row">
        {WORD.map((ch, i) => (
          <Letter key={i} ch={ch} i={i} play={play} />
        ))}
      </View>
      <View className="mt-6 h-6">
        {waking ? (
          <Txt size="caption" tone="muted" accessibilityLiveRegion="polite">
            {t('app.waking')}
          </Txt>
        ) : null}
      </View>
      </Pressable>
      {/* Outside the skip button, so its own buttons stay separate for screen readers. */}
      {waking && demo ? <View className="px-6 pb-12">{demo}</View> : null}
    </View>
  )
}
