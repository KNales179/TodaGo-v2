// Language, appearance, "How TODA-GO works" and sign out, the same on both sides.
import { router } from 'expo-router'
import { useState, useSyncExternalStore } from 'react'
import { Button, Card, Segmented, Txt } from '../../components/ui/index.ts'
import { getLang, setLang, subscribeLang, type Lang } from '../../lib/i18n/index.ts'
import { getPrefs, setPrefs, subscribePrefs, type ThemePref } from '../../lib/prefs.ts'
import { signOutEverywhere } from '../../lib/push.ts'
import { useT } from '../../lib/theme.ts'
import { startTour } from '../tour/tour.ts'

export function Settings({ side }: { side: 'passenger' | 'driver' }) {
  const t = useT()
  const lang = useSyncExternalStore(subscribeLang, getLang)
  const theme = useSyncExternalStore(subscribePrefs, () => getPrefs().theme)
  const [busy, setBusy] = useState(false)
  return (
    <Card className="gap-3">
      <Txt weight="semibold">{t('prof.settings')}</Txt>
      <Txt size="caption" tone="muted">
        {t('prof.language')}
      </Txt>
      <Segmented<Lang>
        options={[
          { value: 'en', label: 'English' },
          { value: 'fil', label: 'Filipino' },
        ]}
        value={lang}
        onChange={(l) => {
          setLang(l)
          void setPrefs({ lang: l })
        }}
      />
      <Txt size="caption" tone="muted">
        {t('prof.theme')}
      </Txt>
      <Segmented<ThemePref>
        options={[
          { value: 'system', label: t('prof.themeSystem') },
          { value: 'light', label: t('prof.themeLight') },
          { value: 'dark', label: t('prof.themeDark') },
        ]}
        value={theme}
        onChange={(v) => void setPrefs({ theme: v })}
      />
      <Button
        testID="how-it-works"
        label={t('tour.how')}
        variant="secondary"
        onPress={() => {
          // The tour starts over from the side's home screen (spec §16).
          startTour(side)
          router.replace(side === 'driver' ? '/driver' : '/passenger')
        }}
      />
      <Button
        testID="sign-out"
        label={t('auth.signOut')}
        variant="danger"
        loading={busy}
        onPress={() => {
          setBusy(true)
          void signOutEverywhere().finally(() => setBusy(false))
        }}
      />
    </Card>
  )
}
