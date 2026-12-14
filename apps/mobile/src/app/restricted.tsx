// A login refused as banned or suspended (spec §14): the reason, and an appeal with the token from the error.
import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Button, Card, Input, Screen, Txt } from '../components/ui/index.ts'
import { ApiFailure } from '../lib/api/http.ts'
import { api } from '../lib/app.ts'
import { errorMessage } from '../lib/errors.ts'
import { useT } from '../lib/theme.ts'

export default function Restricted() {
  const t = useT()
  const p = useLocalSearchParams<{ kind: 'banned' | 'suspended'; reason?: string; until?: string; appealToken: string }>()
  const status = useQuery({ queryKey: ['appeal', p.appealToken], queryFn: () => api.appealStatus(p.appealToken), enabled: !!p.appealToken })
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const pending = sent || status.data?.appeal?.status === 'pending'

  const send = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.appeal(p.appealToken, text.trim())
      setSent(true)
    } catch (err) {
      setError(errorMessage(err instanceof ApiFailure ? err.code : 'unknown'))
    } finally {
      setBusy(false)
    }
  }

  const until = p.until ? new Date(p.until).toLocaleString() : ''
  return (
    <Screen title={t('restricted.title')} back>
      <Card className="gap-2">
        <Txt weight="semibold">{p.kind === 'banned' ? t('restricted.banned') : t('restricted.suspended', { until })}</Txt>
        {p.reason ? <Txt tone="muted">{t('restricted.reason', { reason: p.reason })}</Txt> : null}
      </Card>
      {pending ? (
        <Txt tone="primary">{sent ? t('restricted.appealSent') : t('restricted.appealPending')}</Txt>
      ) : (
        <>
          <Input label={t('restricted.appeal')} hint={t('restricted.appealHint')} value={text} onChangeText={setText} multiline numberOfLines={5} className="min-h-[120px]" />
          {error ? <Txt tone="error">{error}</Txt> : null}
          <Button label={t('restricted.appeal')} onPress={send} loading={busy} disabled={text.trim().length < 10} size="lg" />
        </>
      )}
    </Screen>
  )
}
