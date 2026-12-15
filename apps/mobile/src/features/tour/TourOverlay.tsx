// The tour on screen (spec §16): the screen dimmed around the target, which stays usable through the cut-out,
// and a card with the step's text, Next and Skip. Nothing shows while the next step's target isn't on screen.
import { View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, Txt } from '../../components/ui/index.ts'
import { useT } from '../../lib/theme.ts'
import { endTour, nextStep, useTour } from './tour.ts'

const PAD = 6
const DIM = 'rgba(0,0,0,0.55)'

export function TourOverlay() {
  const t = useT()
  const v = useTour()
  const win = useWindowDimensions()
  const insets = useSafeAreaInsets()
  if (!v) return null
  const x = Math.max(0, v.box.x - PAD)
  const y = Math.max(0, v.box.y - PAD)
  const w = Math.min(win.width - x, v.box.w + PAD * 2)
  const h = v.box.h + PAD * 2
  // The card goes on the side of the screen with more room.
  const below = y + h / 2 < win.height / 2
  const last = v.index === v.count - 1
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, top: 0, width: win.width, height: win.height }}>
      <View style={{ position: 'absolute', left: 0, top: 0, width: win.width, height: y, backgroundColor: DIM }} />
      <View style={{ position: 'absolute', left: 0, top: y + h, width: win.width, height: Math.max(0, win.height - y - h), backgroundColor: DIM }} />
      <View style={{ position: 'absolute', left: 0, top: y, width: x, height: h, backgroundColor: DIM }} />
      <View style={{ position: 'absolute', left: x + w, top: y, width: Math.max(0, win.width - x - w), height: h, backgroundColor: DIM }} />
      <View
        accessibilityViewIsModal
        accessibilityLiveRegion="polite"
        className="absolute left-4 right-4 gap-3 rounded-2xl bg-bg p-4"
        style={below ? { top: Math.min(y + h + 12, win.height - 220) } : { bottom: Math.max(win.height - y + 12, insets.bottom + 12) }}
      >
        <Txt size="caption" tone="muted">
          {t('tour.count', { n: v.index + 1, total: v.count })}
        </Txt>
        <Txt>{t(v.step.text)}</Txt>
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Button testID="tour-skip" label={t('tour.skip')} a11y={t('tour.skip')} variant="ghost" onPress={() => endTour(true)} />
          </View>
          <View className="flex-1">
            <Button testID="tour-next" label={last ? t('tour.done') : t('tour.next')} a11y={last ? t('tour.done') : t('tour.next')} onPress={nextStep} />
          </View>
        </View>
      </View>
    </View>
  )
}
