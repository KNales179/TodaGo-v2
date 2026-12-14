// Forgot password: email → code (+ new password) → back to log in.
import { PasswordSchema } from '@todago/contracts'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Button, Input, Screen, Txt } from '../components/ui/index.ts'
import { ApiFailure } from '../lib/api/http.ts'
import { api } from '../lib/app.ts'
import { errorMessage } from '../lib/errors.ts'
import { useT } from '../lib/theme.ts'

export default function Forgot() {
  const t = useT()
  const params = useLocalSearchParams<{ email?: string }>()
  const [email, setEmail] = useState(params.email ?? '')
  const [sent, setSent] = useState(false)
  const [demo, setDemo] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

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

  const send = () =>
    run(async () => {
      const out = await api.forgotPassword(email.trim())
      setDemo(out.demoCode ?? '')
      setSent(true)
    })
  const reset = () =>
    run(async () => {
      const { resetToken } = await api.verifyResetCode(email.trim(), code.trim())
      await api.resetPassword(resetToken, password)
      router.replace({ pathname: '/login', params: { email: email.trim(), note: t('auth.resetDone') } })
    })

  return (
    <Screen title={t('auth.resetTitle')} back>
      <Input label={t('auth.email')} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" editable={!sent} />
      {!sent ? (
        <Button label={t('auth.sendCode')} onPress={send} loading={busy} disabled={!email} size="lg" />
      ) : (
        <>
          {demo ? <Txt tone="primary">{t('app.demoCode', { code: demo })}</Txt> : null}
          <Input label={t('auth.code')} value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} />
          <Input label={t('auth.newPassword')} value={password} onChangeText={setPassword} secureTextEntry hint={t('auth.passwordHint')} />
          <Button label={t('auth.resetTitle')} onPress={reset} loading={busy} disabled={code.length !== 6 || !PasswordSchema.safeParse(password).success} size="lg" />
        </>
      )}
      {error ? <Txt tone="error">{error}</Txt> : null}
    </Screen>
  )
}
