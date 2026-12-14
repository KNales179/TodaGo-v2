// First open with no town pack (spec §14): size, progress, and a retry that leaves nothing half-installed.
import { useState } from 'react'
import { View } from 'react-native'
import { Logo } from '../../components/Logo'
import { Button, Txt } from '../../components/ui/index.ts'
import { downloadTown } from '../../lib/pack/town-store.ts'
import { useMode, useT } from '../../lib/theme.ts'

const APPROX_SIZE = '3 MB'

export function PackDownload({ onDone }: { onDone: () => void }) {
  const t = useT()
  const mode = useMode()
  const [pct, setPct] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)

  const start = async () => {
    setFailed(false)
    setPct(0)
    try {
      await downloadTown((f) => setPct(Math.round(f * 100)))
      onDone()
    } catch {
      setFailed(true)
      setPct(null)
    }
  }

  return (
    <View className="flex-1 justify-center gap-6 bg-bg px-6">
      <View className="items-center">
        <Logo size={72} mode={mode} />
      </View>
      <Txt size="heading" className="text-center">
        {t('pack.title')}
      </Txt>
      <Txt tone="muted" className="text-center">
        {t('pack.body', { size: APPROX_SIZE })}
      </Txt>
      {pct !== null ? (
        <View className="gap-2" accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: pct }}>
          <View className="h-2 overflow-hidden rounded-full bg-line">
            <View className="h-2 rounded-full bg-primary" style={{ width: `${pct}%` }} />
          </View>
          <Txt size="caption" tone="muted" className="text-center">
            {t('pack.progress', { pct })}
          </Txt>
        </View>
      ) : (
        <Button testID="pack-download" label={failed ? t('app.retry') : t('pack.start')} onPress={start} size="lg" />
      )}
      {failed ? (
        <Txt size="caption" tone="error" className="text-center">
          {t('pack.failed')}
        </Txt>
      ) : null}
    </View>
  )
}
