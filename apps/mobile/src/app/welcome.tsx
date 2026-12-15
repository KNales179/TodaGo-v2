import { router } from 'expo-router'
import { useSyncExternalStore } from 'react'
import { View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Logo } from '../components/Logo'
import { Button, Segmented, Txt } from '../components/ui/index.ts'
import { TryDemo } from '../features/demo/TryDemo.tsx'
import { getLang, setLang, subscribeLang, type Lang } from '../lib/i18n/index.ts'
import { setPrefs } from '../lib/prefs.ts'
import { useMode, useT } from '../lib/theme.ts'

export default function Welcome() {
  const t = useT()
  const mode = useMode()
  const lang = useSyncExternalStore(subscribeLang, getLang)
  const pick = (l: Lang) => {
    setLang(l)
    void setPrefs({ lang: l })
  }
  return (
    <SafeAreaView className="flex-1 justify-between bg-bg px-6 py-8">
      <Segmented<Lang>
        options={[
          { value: 'en', label: 'English' },
          { value: 'fil', label: 'Filipino' },
        ]}
        value={lang}
        onChange={pick}
      />
      <View className="items-center gap-4">
        <Logo size={104} mode={mode} />
        <Txt size="heading" tone="primary">
          {t('app.name')}
        </Txt>
        <Txt tone="muted" className="text-center">
          {t('auth.welcome')}
        </Txt>
      </View>
      <View className="gap-3">
        <Button testID="go-login" label={t('auth.login')} onPress={() => router.push('/login')} size="lg" />
        <Button testID="go-register" label={t('auth.register')} variant="secondary" onPress={() => router.push('/register')} size="lg" />
        <Txt weight="semibold" className="mt-4 text-center">
          {t('demo.try')}
        </Txt>
        <TryDemo navigate />
      </View>
    </SafeAreaView>
  )
}
