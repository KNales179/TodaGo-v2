// The demo logins on the login screen (spec §16), from GET /v1/demo. Nothing shows when the server isn't in
// demo mode (it answers 404) or can't be reached.
import type { DemoLoginOut } from '@todago/contracts'
import { useQuery } from '@tanstack/react-query'
import { View } from 'react-native'
import { Button, Card, Txt } from '../../components/ui/index.ts'
import { api } from '../../lib/app.ts'
import type { MsgKey } from '../../lib/i18n/en.ts'
import { useT } from '../../lib/theme.ts'

/** The phone app's logins: passengers, drivers and presidents. The admin signs in on the website. */
const ON_PHONE: DemoLoginOut['role'][] = ['passenger', 'driver', 'president']

export function DemoLogins({ onPick }: { onPick: (email: string, password: string) => void }) {
  const t = useT()
  const demo = useQuery({ queryKey: ['demo'], queryFn: api.demo, retry: false, staleTime: Infinity })
  const logins = demo.data?.logins.filter((l) => ON_PHONE.includes(l.role)) ?? []
  if (logins.length === 0) return null
  return (
    <Card className="gap-3">
      <Txt weight="semibold">{t('demo.logins')}</Txt>
      <Txt size="caption" tone="muted">
        {t('demo.loginsBody', { password: logins[0]!.password })}
      </Txt>
      {logins.map((l) => (
        <View key={l.email} className="flex-row items-center gap-3">
          <View className="flex-1">
            <Txt size="caption" weight="semibold">
              {t(`demo.role.${l.role}` as MsgKey)}
            </Txt>
            <Txt size="caption" tone="muted" selectable>
              {l.email}
            </Txt>
          </View>
          <Button testID={`demo-login-${l.role}`} label={t('demo.use')} variant="secondary" onPress={() => onPick(l.email, l.password)} />
        </View>
      ))}
    </Card>
  )
}
