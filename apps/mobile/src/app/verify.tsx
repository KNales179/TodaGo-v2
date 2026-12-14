// Email code after sign-up (or after logging in unverified). Signs in by itself when the password is still in memory.
import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { Button, Input, Screen, Txt } from '../components/ui/index.ts'
import { cooldownLeft } from '../features/auth/auth.logic.ts'
import { takePendingLogin } from '../features/auth/pending.ts'
import { ApiFailure } from '../lib/api/http.ts'
import { api, keys, queryClient, session } from '../lib/app.ts'
import { errorMessage } from '../lib/errors.ts'
import { useT } from '../lib/theme.ts'

export default function Verify() {
  const t = useT()
  const params = useLocalSearchParams<{ email?: string; demoCode?: string }>()
  const me = useQuery({ queryKey: keys.me, queryFn: api.me, enabled: !!session.current() && !params.email })
  const email = params.email || me.data?.account.email || ''
  const [code, setCode] = useState('')
  const [demo, setDemo] = useState(params.demoCode || '')
  const [sentAt, setSentAt] = useState<number | null>(Date.now())
  const [now, setNow] = useState(Date.now())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const left = cooldownLeft(sentAt, now)

  useEffect(() => {
    if (left <= 0) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [left])

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.verifyEmail(email, code.trim())
      const pending = takePendingLogin(email)
      if (pending) await session.signIn(await api.login(pending.email, pending.password))
      if (session.current()) {
        await queryClient.invalidateQueries({ queryKey: keys.me })
        router.replace('/')
      } else router.replace({ pathname: '/login', params: { email } })
    } catch (err) {
      setError(errorMessage(err instanceof ApiFailure ? err.code : 'unknown'))
    } finally {
      setBusy(false)
    }
  }

  const resend = async () => {
    setError(null)
    try {
      const out = await api.resendCode(email)
      setDemo(out.demoCode ?? '')
      setSentAt(Date.now())
      setNow(Date.now())
    } catch (err) {
      setError(errorMessage(err instanceof ApiFailure ? err.code : 'unknown'))
    }
  }

  return (
    <Screen title={t('auth.verifyTitle')} back>
      <Txt tone="muted">{t('auth.verifyBody', { email })}</Txt>
      {demo ? <Txt tone="primary">{t('app.demoCode', { code: demo })}</Txt> : null}
      <Input testID="verify-code" label={t('auth.code')} value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" textContentType="oneTimeCode" />
      {error ? <Txt tone="error">{error}</Txt> : null}
      <Button testID="verify-submit" label={t('auth.verify')} onPress={submit} loading={busy} disabled={code.trim().length !== 6} size="lg" />
      <Button label={left > 0 ? t('auth.resendIn', { s: left }) : t('auth.resend')} variant="ghost" onPress={resend} disabled={left > 0} />
    </Screen>
  )
}
