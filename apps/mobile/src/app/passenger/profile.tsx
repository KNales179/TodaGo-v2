// Passenger profile (spec §14): discount ID, saved places, settings.
import { useQuery } from '@tanstack/react-query'
import { useState, useSyncExternalStore } from 'react'
import { View } from 'react-native'
import { Badge, Button, Card, Input, ListRow, Screen, Segmented, Txt } from '../../components/ui/index.ts'
import { WhereTo } from '../../features/booking/WhereTo.tsx'
import { Settings } from '../../features/profile/Settings.tsx'
import { uploadDocument } from '../../features/profile/upload.ts'
import { ApiFailure } from '../../lib/api/http.ts'
import { api, keys, queryClient } from '../../lib/app.ts'
import { errorMessage } from '../../lib/errors.ts'
import { getPrefs, setPrefs, subscribePrefs } from '../../lib/prefs.ts'
import { savePlace, type SavedKind } from '../../lib/saved-places.ts'
import { useT } from '../../lib/theme.ts'

type Kind = 'senior' | 'pwd' | 'student'
const STATUS_TONE = { none: 'info', pending: 'warn', approved: 'good', rejected: 'bad' } as const

export default function PassengerProfile() {
  const t = useT()
  const me = useQuery({ queryKey: keys.me, queryFn: api.me })
  const saved = useSyncExternalStore(subscribePrefs, () => getPrefs().saved)
  const [kind, setKind] = useState<Kind>('student')
  const [validUntil, setValidUntil] = useState('')
  const [uploaded, setUploaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState<SavedKind | null>(null)

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (err) {
      setError(errorMessage(err instanceof ApiFailure ? err.code : 'unknown'))
    } finally {
      setBusy(false)
    }
  }

  const p = me.data?.passenger
  const disc = p?.discount
  return (
    <>
      <Screen title={t('nav.profile')}>
        {p ? (
          <Card className="gap-1">
            <Txt size="section">{p.name}</Txt>
            <Txt tone="muted">{p.phone}</Txt>
            <Txt tone="muted">{me.data?.account.email}</Txt>
          </Card>
        ) : null}

        <Card className="gap-3">
          <View className="flex-row items-center justify-between">
            <Txt weight="semibold">{t('prof.discount')}</Txt>
            {disc ? <Badge label={t(`prof.discountStatus.${disc.status}`)} tone={STATUS_TONE[disc.status]} /> : null}
          </View>
          {disc?.status === 'approved' || disc?.status === 'pending' ? (
            <Txt tone="muted">
              {disc.kind ? t(`prof.${disc.kind}`) : ''} {disc.validUntil ? `· ${disc.validUntil.slice(0, 10)}` : ''}
            </Txt>
          ) : (
            <>
              <Segmented<Kind>
                options={[
                  { value: 'student', label: t('prof.student') },
                  { value: 'senior', label: t('prof.senior') },
                  { value: 'pwd', label: t('prof.pwd') },
                ]}
                value={kind}
                onChange={setKind}
              />
              <Input label={t('prof.validUntil')} value={validUntil} onChangeText={setValidUntil} placeholder="2027-06-30" keyboardType="numbers-and-punctuation" />
              <Button
                label={uploaded ? `✓ ${t('prof.uploaded')}` : t('prof.uploadId')}
                variant="secondary"
                onPress={() => run(async () => setUploaded(await uploadDocument('discount_id')))}
              />
              <Button
                label={t('app.save')}
                disabled={!uploaded || !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)}
                loading={busy}
                onPress={() =>
                  run(async () => {
                    queryClient.setQueryData(keys.me, await api.discount(kind, validUntil))
                  })
                }
              />
            </>
          )}
        </Card>

        <Card className="gap-1">
          <Txt weight="semibold">{t('book.saved')}</Txt>
          {(['home', 'school', 'work'] as const).map((k) => {
            const s = saved.find((x) => x.kind === k)
            return <ListRow key={k} title={t(`book.${k}`)} subtitle={s?.label ?? t('book.saveAs')} onPress={() => setSaving(k)} />
          })}
        </Card>

        {error ? <Txt tone="error">{error}</Txt> : null}
        <Settings side="passenger" />
      </Screen>
      {saving ? (
        <WhereTo
          title={t(`book.${saving}`)}
          near={null}
          onClose={() => setSaving(null)}
          onPick={(r) => {
            if (r !== 'me') void setPrefs({ saved: savePlace(saved, { kind: saving, label: r.label, point: r.point }) })
            setSaving(null)
          }}
        />
      ) : null}
    </>
  )
}
