import { CORE_VERSION } from '@todago/core'
import { Text, useColorScheme, View } from 'react-native'
import { Logo } from '../components/Logo'

export default function Home() {
  const mode = useColorScheme() === 'dark' ? 'dark' : 'light'
  return (
    <View className="flex-1 items-center justify-center gap-6 bg-bg p-6">
      <Logo size={96} mode={mode} />
      <Text className="font-display text-heading text-ink">TODA-GO</Text>
      <Text className="font-body text-caption text-muted">core {CORE_VERSION}</Text>
    </View>
  )
}
