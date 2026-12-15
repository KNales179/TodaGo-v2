// Driver profile (spec §14): verification, GCash number (email code), documents, TODA invites, settings.
import { PhoneSchema } from '@todago/contracts'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'
import { Badge, Button, Card, Input, ListRow, Screen, Txt } from '../../components/ui/index.ts'
import { Settings } from '../../features/profile/Settings.tsx'
import { uploadDocument } from '../../features/profile/upload.ts'
import { ApiFailure } from '../../lib/api/http.ts'
import type { UploadPurpose } from '../../lib/api/client.ts'
import { api, keys, queryClient } from '../../lib/app.ts'
import { errorMessage } from '../../lib/errors.ts'
import { useT } from '../../lib/theme.ts'

const DOCS: UploadPurpose[] = ['id_photo', 'selfie', 'gcash_qr']
const VERIFY_TONE = { pending: 'warn', approved: 'good', rejected: 'bad' } as const

export default function DriverProfile() {
  const t = useT()
  const me = useQuery({ queryKey: keys.me, queryFn: api.me })
  const invites = useQuery({ queryKey: keys.invites, queryFn: api.invites })
  const [number, setNumber] = useState('')
  const [codeSent, setCodeSent] = useState(false)
  const [demo, setDemo] = useState('')
  const [code, setCode] = useState('')
  const [done, setDone] = useState<string | null>(null)
  const [uploaded, setUploaded] = useState<Partial<Record<UploadPurpose, boolean>>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = async (tag: string, fn: () => Promise<void>) => {
    setBusy(tag)
    setError(null)
    setDone(null)
    try {
      await fn()
    } catch (err) {
      setError(errorMessage(err instanceof ApiFailure ? err.code : 'unknown'))
    } finally {
      setBusy(null)
    }
  }

  const d = me.data?.driver
  const status = d?.verification.status
  return (
    <Screen title={t('nav.profile')}>
      {d ? (
        <Card className="gap-1">
          <Txt size="section">{d.name}</Txt>
          <Txt tone="muted">
            {d.trikeColor} · {d.plate} · {t('drv.capacity', { n: d.capacity })}
          </Txt>
          {status ? <Badge label={t('prof.verification', { status })} tone={VERIFY_TONE[status]} /> : null}
          {d.verification.note ? <Txt tone="muted">{d.verification.note}</Txt> : null}
        </Card>
      ) : null}

      <Card className="gap-3">
        <Txt weight="semibold">{t('prof.payout')}</Txt>
        <Txt tone="muted">{d?.payout.gcashNumber ?? '—'}</Txt>
        {!codeSent ? (
          <>
            <Input label={t('prof.payoutChange')} value={number} onChangeText={setNumber} keyboardType="phone-pad" placeholder="09XXXXXXXXX" />
            <Button
              label={t('auth.sendCode')}
              disabled={!PhoneSchema.safeParse(number).success}
              loading={busy === 'payout'}
              onPress={() =>
                run('payout', async () => {
                  const out = await api.payout(number)
                  setDemo(out.demoCode ?? '')
                  setCodeSent(true)
                })
              }
            />
          </>
        ) : (
          <>
            <Txt tone="muted">{t('prof.payoutCodeSent')}</Txt>
            {demo ? <Txt tone="primary">{t('app.demoCode', { code: demo })}</Txt> : null}
            <Input label={t('auth.code')} value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} />
            <Button
              label={t('auth.verify')}
              disabled={code.length !== 6}
              loading={busy === 'payout'}
              onPress={() =>
                run('payout', async () => {
                  queryClient.setQueryData(keys.me, await api.payoutConfirm(code))
                  setCodeSent(false)
                  setCode('')
                  setNumber('')
                  setDone(t('prof.payoutDone'))
                })
              }
            />
          </>
        )}
        {done ? <Txt tone="primary">{done}</Txt> : null}
      </Card>

      <Card className="gap-2">
        <Txt weight="semibold">{t('prof.documents')}</Txt>
        {DOCS.map((p) => (
          <View key={p} className="flex-row items-center justify-between gap-2">
            <Txt className="flex-1">{t(`prof.doc.${p}`)}</Txt>
            <Button
              label={uploaded[p] ? `✓ ${t('prof.uploaded')}` : t('prof.upload')}
              variant="secondary"
              loading={busy === p}
              onPress={() =>
                run(p, async () => {
                  const ok = await uploadDocument(p)
                  if (ok) setUploaded((u) => ({ ...u, [p]: true }))
                })
              }
            />
          </View>
        ))}
      </Card>

      {(invites.data?.items ?? []).filter((i) => i.status === 'pending').length ? (
        <Card className="gap-1">
          <Txt weight="semibold">{t('prof.invites')}</Txt>
          {(invites.data?.items ?? [])
            .filter((i) => i.status === 'pending')
            .map((i) => (
              <ListRow
                key={i.id}
                title={i.todaName}
                right={t('prof.join')}
                onPress={() =>
                  void run(i.id, async () => {
                    await api.acceptInvite(i.id)
                    await Promise.all([invites.refetch(), me.refetch()])
                  })
                }
              />
            ))}
        </Card>
      ) : null}

      {error ? <Txt tone="error">{error}</Txt> : null}
      <Settings side="driver" />
    </Screen>
  )
}
