// On every open: offers a newer APK (native changes) or a downloaded code update (restart). Quiet when offline,
// in Expo Go and in the browser. "Later" keeps the code update, which then starts on the next open by itself.
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { Button, Sheet, Txt } from '../../components/ui/index.ts'
import type { Release } from '../../lib/updates/app-update.logic.ts'
import { checkApkUpdate, checkCodeUpdate, openApk, restartIntoUpdate } from '../../lib/updates/app-update.ts'
import { useT } from '../../lib/theme.ts'

type Offer = { kind: 'code' } | { kind: 'apk'; release: Release }

export function UpdatePrompt() {
  const t = useT()
  const [offer, setOffer] = useState<Offer | null>(null)

  useEffect(() => {
    let live = true
    void (async () => {
      const release = await checkApkUpdate()
      if (release) {
        if (live) setOffer({ kind: 'apk', release })
        return
      }
      if ((await checkCodeUpdate()) && live) setOffer({ kind: 'code' })
    })()
    return () => void (live = false)
  }, [])

  if (!offer) return null
  return (
    <Sheet>
      <View testID="update-prompt" accessibilityRole="alert" className="gap-3">
        <Txt weight="semibold">{offer.kind === 'apk' ? t('update.apk', { version: offer.release.version }) : t('update.ready')}</Txt>
        <Button
          testID="update-go"
          label={offer.kind === 'apk' ? t('update.download') : t('update.restart')}
          onPress={() => void (offer.kind === 'apk' ? openApk(offer.release) : restartIntoUpdate())}
        />
        <Button testID="update-later" variant="secondary" label={t('update.later')} onPress={() => setOffer(null)} />
      </View>
    </Sheet>
  )
}
