// First open with no town pack (option A): the app needs the internet once. Size, progress, and a retry that leaves
// nothing half-installed; with no connection it says so and waits for Retry.
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { Logo } from '../../components/Logo'
import { Button, Txt } from '../../components/ui/index.ts'
import { downloadProblem, sizeLabel } from '../../lib/pack/pack.logic.ts'
import { downloadTown, townSize } from '../../lib/pack/town-store.ts'
import { useMode, useT } from '../../lib/theme.ts'

export function PackDownload({ onDone }: { onDone: () => void }) {
  const t = useT()
  const mode = useMode()
  const [pct, setPct] = useState<number | null>(null)
  const [problem, setProblem] = useState<'offline' | 'failed' | null>(null)
  const [bytes, setBytes] = useState<number | null>(null)

  const check = () =>
    townSize().then(
      (n) => {
        setBytes(n)
        setProblem(null)
        return true
      },
      () => {
        setProblem('offline')
        return false
      },
    )
  useEffect(() => void check(), [])

  const start = async () => {
    setProblem(null)
    if (bytes === null && !(await check())) return
    setPct(0)
    try {
      await downloadTown((f) => setPct(Math.round(f * 100)))
      onDone()
    } catch (err) {
      setProblem(downloadProblem(err))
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
        {t('pack.body', { size: sizeLabel(bytes) ?? t('pack.sizeUnknown') })}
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
        <Button testID="pack-download" label={problem ? t('app.retry') : t('pack.start')} onPress={start} size="lg" />
      )}
      {problem ? (
        <Txt size="caption" tone="error" className="text-center">
          {t(problem === 'offline' ? 'pack.offline' : 'pack.failed')}
        </Txt>
      ) : null}
    </View>
  )
}
