import { RegisterBody } from '@todago/contracts'
import { router } from 'expo-router'
import { useState } from 'react'
import { Button, Input, Screen, Segmented, Txt } from '../components/ui/index.ts'
import { fieldErrors } from '../features/auth/auth.logic.ts'
import { setPendingLogin } from '../features/auth/pending.ts'
import { ApiFailure } from '../lib/api/http.ts'
import { api } from '../lib/app.ts'
import { errorMessage } from '../lib/errors.ts'
import { useT } from '../lib/theme.ts'

type Role = 'passenger' | 'driver'

export default function Register() {
  const t = useT()
  const [role, setRole] = useState<Role>('passenger')
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '', licenseNo: '', plate: '', trikeColor: '', capacity: '4' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }))

  const submit = async () => {
    const body = role === 'passenger' ? { role, name: f.name, email: f.email, phone: f.phone, password: f.password } : { role, ...f, capacity: Number(f.capacity) }
    const parsed = RegisterBody.safeParse(body)
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error))
      return
    }
    setErrors({})
    setError(null)
    setBusy(true)
    try {
      const out = await api.register(parsed.data)
      setPendingLogin({ email: parsed.data.email, password: f.password })
      router.replace({ pathname: '/verify', params: { email: parsed.data.email, demoCode: out.demoCode ?? '' } })
    } catch (err) {
      setErrors(fieldErrors(err))
      setError(errorMessage(err instanceof ApiFailure ? err.code : 'unknown'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen title={t('auth.register')} back>
      <Segmented<Role>
        options={[
          { value: 'passenger', label: t('auth.asPassenger') },
          { value: 'driver', label: t('auth.asDriver') },
        ]}
        value={role}
        onChange={setRole}
      />
      <Input testID="reg-name" label={t('auth.name')} value={f.name} onChangeText={set('name')} error={errors.name} autoComplete="name" />
      <Input testID="reg-email" label={t('auth.email')} value={f.email} onChangeText={set('email')} error={errors.email} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <Input testID="reg-phone" label={t('auth.phone')} value={f.phone} onChangeText={set('phone')} error={errors.phone} keyboardType="phone-pad" placeholder="09XXXXXXXXX" autoComplete="tel" />
      <Input testID="reg-password" label={t('auth.password')} value={f.password} onChangeText={set('password')} error={errors.password} hint={t('auth.passwordHint')} secureTextEntry autoComplete="new-password" />
      {role === 'driver' ? (
        <>
          <Input testID="reg-license" label={t('auth.license')} value={f.licenseNo} onChangeText={set('licenseNo')} error={errors.licenseNo} autoCapitalize="characters" />
          <Input testID="reg-plate" label={t('auth.plate')} value={f.plate} onChangeText={set('plate')} error={errors.plate} autoCapitalize="characters" />
          <Input testID="reg-color" label={t('auth.trikeColor')} value={f.trikeColor} onChangeText={set('trikeColor')} error={errors.trikeColor} />
          <Txt size="caption" weight="medium" tone="muted">
            {t('auth.capacity')}
          </Txt>
          <Segmented
            options={[
              { value: '4', label: '4' },
              { value: '6', label: '6' },
            ]}
            value={f.capacity}
            onChange={set('capacity')}
          />
        </>
      ) : null}
      {error ? <Txt tone="error">{error}</Txt> : null}
      <Button testID="reg-submit" label={t('auth.register')} onPress={submit} loading={busy} size="lg" />
    </Screen>
  )
}
