// Sends each account to its side once /v1/me answers (spec §14).
import { useQuery } from '@tanstack/react-query'
import { Redirect } from 'expo-router'
import { useSyncExternalStore } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { Button, Txt } from '../components/ui/index.ts'
import { homeFor } from '../features/auth/auth.logic.ts'
import { ApiFailure } from '../lib/api/http.ts'
import { api, keys, session } from '../lib/app.ts'
import { errorMessage } from '../lib/errors.ts'
import { useColors, useT } from '../lib/theme.ts'

export default function Index() {
  const t = useT()
  const c = useColors()
  const signedIn = useSyncExternalStore(session.subscribe, () => !!session.current())
  const me = useQuery({ queryKey: keys.me, queryFn: api.me, enabled: signedIn })
  if (!signedIn) return <Redirect href="/welcome" />
  if (me.data) return <Redirect href={homeFor(me.data)} />
  if (me.error) {
    const code = me.error instanceof ApiFailure ? me.error.code : 'unknown'
    if (code === 'signed_out') return <Redirect href="/welcome" />
    return (
      <View className="flex-1 items-center justify-center gap-4 bg-bg px-6">
        <Txt className="text-center">{errorMessage(code)}</Txt>
        <Button label={t('app.retry')} onPress={() => void me.refetch()} />
      </View>
    )
  }
  return (
    <View className="flex-1 items-center justify-center bg-bg">
      <ActivityIndicator color={c.primary} accessibilityLabel={t('app.loading')} />
    </View>
  )
}
