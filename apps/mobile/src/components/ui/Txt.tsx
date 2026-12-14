import type { ReactNode } from 'react'
import { Text, type TextProps } from 'react-native'

const SIZE = { heading: 'font-display text-heading', section: 'font-title text-section', body: 'font-body text-body', caption: 'font-body text-caption' }
const TONE = { ink: 'text-ink', muted: 'text-muted', primary: 'text-primary', accent: 'text-accentText', error: 'text-error', onPrimary: 'text-onPrimary' }

export interface TxtProps extends TextProps {
  size?: keyof typeof SIZE
  tone?: keyof typeof TONE
  weight?: 'medium' | 'semibold'
  className?: string
  children?: ReactNode
}

/** All text in the app: the brand scale (28/20/16/13) and tokens only. */
export function Txt({ size = 'body', tone = 'ink', weight, className = '', ...rest }: TxtProps) {
  const w = weight && (size === 'body' || size === 'caption') ? (weight === 'medium' ? 'font-medium' : 'font-semibold') : ''
  return <Text className={`${SIZE[size]} ${TONE[tone]} ${w} ${className}`} maxFontSizeMultiplier={1.6} {...rest} />
}
