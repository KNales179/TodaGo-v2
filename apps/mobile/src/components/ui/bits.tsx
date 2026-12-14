// Small building blocks: Card, Sheet, Badge, Banner, ListRow, Segmented, Stars.
import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import { Txt } from './Txt.tsx'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <View className={`rounded-2xl bg-surface p-4 ${className}`}>{children}</View>
}

/** The bottom panel over the map. */
export function Sheet({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <View className={`absolute bottom-0 left-0 right-0 gap-3 rounded-t-3xl border-t border-line bg-bg px-5 pb-8 pt-4 ${className}`}>{children}</View>
}

const BADGE = { info: 'bg-primary/10', good: 'bg-primary/15', warn: 'bg-gold/25', bad: 'bg-error/15' }
export function Badge({ label, tone = 'info' }: { label: string; tone?: keyof typeof BADGE }) {
  return (
    <View className={`self-start rounded-full px-3 py-1 ${BADGE[tone]}`}>
      <Txt size="caption" weight="semibold" tone={tone === 'bad' ? 'error' : 'ink'}>
        {label}
      </Txt>
    </View>
  )
}

export function Banner({ text, tone = 'info', action, onAction }: { text: string; tone?: 'info' | 'error'; action?: string; onAction?: () => void }) {
  return (
    <View accessibilityRole="alert" className={`flex-row items-center gap-3 px-4 py-3 ${tone === 'error' ? 'bg-error' : 'bg-primary'}`}>
      <Txt size="caption" tone="onPrimary" className="flex-1">
        {text}
      </Txt>
      {action && onAction ? (
        <Pressable accessibilityRole="button" accessibilityLabel={action} onPress={onAction} className="min-h-[48px] justify-center px-2">
          <Txt size="caption" weight="semibold" tone="onPrimary">
            {action}
          </Txt>
        </Pressable>
      ) : null}
    </View>
  )
}

export function ListRow({ title, subtitle, right, onPress, testID }: { title: string; subtitle?: string; right?: string; onPress?: () => void; testID?: string }) {
  const body = (
    <View className="min-h-[56px] flex-row items-center gap-3 border-b border-line py-3">
      <View className="flex-1 gap-0.5">
        <Txt weight="medium" numberOfLines={1}>
          {title}
        </Txt>
        {subtitle ? (
          <Txt size="caption" tone="muted" numberOfLines={2}>
            {subtitle}
          </Txt>
        ) : null}
      </View>
      {right ? <Txt weight="semibold">{right}</Txt> : null}
    </View>
  )
  return onPress ? (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={title} onPress={onPress} className="active:opacity-70">
      {body}
    </Pressable>
  ) : (
    body
  )
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string; hint?: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View className="flex-row gap-2">
      {options.map((o) => {
        const on = o.value === value
        return (
          <Pressable
            key={o.value}
            testID={`seg-${o.value}`}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            className={`min-h-[48px] flex-1 items-center justify-center rounded-xl border px-2 py-2 ${on ? 'border-primary bg-primary/10' : 'border-line bg-bg'}`}
          >
            <Txt size="caption" weight="semibold" tone={on ? 'primary' : 'ink'}>
              {o.label}
            </Txt>
            {o.hint ? (
              <Txt size="caption" tone="muted" numberOfLines={1}>
                {o.hint}
              </Txt>
            ) : null}
          </Pressable>
        )
      })}
    </View>
  )
}

export function Stars({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <View accessibilityLabel={label} className="flex-row justify-center gap-2">
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} testID={`star-${n}`} accessibilityRole="button" accessibilityLabel={`${n}`} onPress={() => onChange(n)} className="h-12 w-12 items-center justify-center">
          <Txt size="heading" tone={n <= value ? 'accent' : 'muted'}>
            {n <= value ? '★' : '☆'}
          </Txt>
        </Pressable>
      ))}
    </View>
  )
}
