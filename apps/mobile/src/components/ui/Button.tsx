import { ActivityIndicator, Pressable, View } from 'react-native'
import { useColors } from '../../lib/theme.ts'
import { Txt } from './Txt.tsx'

const BG = { primary: 'bg-primary', secondary: 'bg-surface border border-line', danger: 'bg-error', ghost: 'bg-transparent' }
const FG = { primary: 'onPrimary', secondary: 'primary', danger: 'onPrimary', ghost: 'primary' } as const

export interface ButtonProps {
  label: string
  onPress: () => void
  variant?: keyof typeof BG
  /** lg is the drivers' 56 dp target; md is 48 dp. */
  size?: 'md' | 'lg'
  loading?: boolean
  disabled?: boolean
  /** Why it is disabled, read to screen readers and shown under the button. */
  disabledReason?: string
  testID?: string
  className?: string
  /** Spoken label when the visible one is a symbol. */
  a11y?: string
}

export function Button({ label, onPress, variant = 'primary', size = 'md', loading, disabled, disabledReason, testID, className = '', a11y }: ButtonProps) {
  const c = useColors()
  const off = disabled || loading
  return (
    <View className={className}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={a11y ?? label}
        accessibilityHint={disabled ? disabledReason : undefined}
        accessibilityState={{ disabled: !!off, busy: !!loading }}
        disabled={off}
        onPress={onPress}
        className={`${BG[variant]} ${size === 'lg' ? 'min-h-[56px]' : 'min-h-[48px]'} flex-row items-center justify-center rounded-2xl px-5 ${off ? 'opacity-50' : 'active:opacity-80'}`}
      >
        {loading ? <ActivityIndicator color={variant === 'primary' || variant === 'danger' ? c.onPrimary : c.primary} /> : <Txt weight="semibold" tone={FG[variant]}>{label}</Txt>}
      </Pressable>
      {disabled && disabledReason ? (
        <Txt size="caption" tone="muted" className="mt-1 text-center">
          {disabledReason}
        </Txt>
      ) : null}
    </View>
  )
}
