import { View } from 'react-native'
import { Txt } from './Txt.tsx'

/** One row of steps; `current` is highlighted, earlier ones are done. */
export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={steps[current]} accessibilityValue={{ min: 0, max: steps.length - 1, now: current }} className="flex-row gap-1">
      {steps.map((s, i) => (
        <View key={s} className="flex-1 gap-1">
          <View className={`h-1.5 rounded-full ${i <= current ? 'bg-primary' : 'bg-line'}`} />
          <Txt size="caption" tone={i === current ? 'primary' : 'muted'} weight={i === current ? 'semibold' : undefined} numberOfLines={1}>
            {s}
          </Txt>
        </View>
      ))}
    </View>
  )
}
