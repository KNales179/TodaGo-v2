import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Button, Input, Screen, Txt } from '../components/ui/index.ts'
import { restrictionFrom } from '../features/auth/auth.logic.ts'
import { DemoLogins } from '../features/demo/DemoLogins.tsx'
import { ApiFailure } from '../lib/api/http.ts'
import { api, keys, queryClient, session } from '../lib/app.ts'
import { errorMessage } from '../lib/errors.ts'
import { useT } from '../lib/theme.ts'

export default function Login() {
  const t = useT()
  const params = useLocalSearchParams<{ email?: string; note?: string }>()
  const [email, setEmail] = useState(params.email ?? '')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      const out = await api.login(email.trim(), password)
      await session.signIn(out)
      await queryClient.invalidateQueries({ queryKey: keys.me })
      router.replace('/')
    } catch (err) {
      const r = restrictionFrom(err)
      if (r) router.push({ pathname: '/restricted', params: { kind: r.kind, reason: r.reason ?? '', until: r.until ?? '', appealToken: r.appealToken } })
      else setError(errorMessage(err instanceof ApiFailure ? err.code : 'unknown'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen title={t('auth.login')} back>
      {params.note ? <Txt tone="primary">{params.note}</Txt> : null}
      <Input testID="login-email" label={t('auth.email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
      <Input testID="login-password" label={t('auth.password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" textContentType="password" />
      {error ? <Txt tone="error">{error}</Txt> : null}
      <Button testID="login-submit" label={t('auth.login')} onPress={submit} loading={busy} disabled={!email || !password} size="lg" />
      <Button label={t('auth.forgot')} variant="ghost" onPress={() => router.push({ pathname: '/forgot', params: { email } })} />
      <DemoLogins
        onPick={(e, p) => {
          setEmail(e)
          setPassword(p)
          setError(null)
        }}
      />
    </Screen>
  )
}
