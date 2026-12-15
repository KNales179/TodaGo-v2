// "Try the demo" (spec §16): pick a side and go, with no account and no server.
import { useState } from 'react'
import { View } from 'react-native'
import { Button, Txt } from '../../components/ui/index.ts'
import type { DemoRole } from '../../lib/demo/world.ts'
import { useT } from '../../lib/theme.ts'
import { startDemo } from './demo.actions.ts'

export function TryDemo({ navigate, compact }: { navigate: boolean; compact?: boolean }) {
  const t = useT()
  const [busy, setBusy] = useState<DemoRole | null>(null)
  const go = (role: DemoRole) => {
    setBusy(role)
    void startDemo(role, { navigate }).finally(() => setBusy(null))
  }
  return (
    <View className="gap-3">
      {compact ? null : (
        <Txt tone="muted" size="caption" className="text-center">
          {t('demo.tryBody')}
        </Txt>
      )}
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Button testID="demo-passenger" label={t('demo.asPassenger')} variant="secondary" loading={busy === 'passenger'} disabled={busy !== null} onPress={() => go('passenger')} />
        </View>
        <View className="flex-1">
          <Button testID="demo-driver" label={t('demo.asDriver')} variant="secondary" loading={busy === 'driver'} disabled={busy !== null} onPress={() => go('driver')} />
        </View>
      </View>
    </View>
  )
}
