import { TextInput, View, type TextInputProps } from 'react-native'
import { useColors } from '../../lib/theme.ts'
import { Txt } from './Txt.tsx'

export interface InputProps extends TextInputProps {
  label: string
  error?: string | null
  hint?: string
}

export function Input({ label, error, hint, className = '', ...rest }: InputProps & { className?: string }) {
  const c = useColors()
  return (
    <View className="gap-1">
      <Txt size="caption" weight="medium" tone="muted">
        {label}
      </Txt>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        {...rest}
        className={`min-h-[48px] rounded-xl border bg-bg px-4 font-body text-body text-ink ${error ? 'border-error' : 'border-line'} ${className}`}
      />
      {error ? (
        <Txt size="caption" tone="error">
          {error}
        </Txt>
      ) : hint ? (
        <Txt size="caption" tone="muted">
          {hint}
        </Txt>
      ) : null}
    </View>
  )
}
