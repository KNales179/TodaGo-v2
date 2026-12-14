import { router } from 'expo-router'
import type { ReactNode } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useT } from '../../lib/theme.ts'
import { Txt } from './Txt.tsx'

export function Screen({ title, back, scroll = true, children, footer }: { title?: string; back?: boolean; scroll?: boolean; children: ReactNode; footer?: ReactNode }) {
  const t = useT()
  const body = scroll ? (
    <ScrollView contentContainerClassName="gap-4 px-5 pb-10" keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  ) : (
    <View className="flex-1 gap-4 px-5">{children}</View>
  )
  return (
    <SafeAreaView className="flex-1 bg-bg" edges={['top', 'bottom']}>
      {title || back ? (
        <View className="min-h-[56px] flex-row items-center gap-2 px-3">
          {back ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('app.back')} onPress={() => router.back()} className="h-12 w-12 items-center justify-center">
              <Txt size="section" tone="primary">
                ‹
              </Txt>
            </Pressable>
          ) : (
            <View className="w-2" />
          )}
          {title ? (
            <Txt size="section" accessibilityRole="header">
              {title}
            </Txt>
          ) : null}
        </View>
      ) : null}
      {body}
      {footer ? <View className="px-5 pb-4">{footer}</View> : null}
    </SafeAreaView>
  )
}
