// Earnings for today and the last 7 days (spec §14), in Lucena days like the server and the history.
import { useQuery } from '@tanstack/react-query'
import { View } from 'react-native'
import { Card, ListRow, Screen, Txt } from '../../components/ui/index.ts'
import { dayRange, weekRange } from '../../features/profile/earnings.logic.ts'
import { api, keys } from '../../lib/app.ts'
import { peso } from '../../lib/format.ts'
import { useT } from '../../lib/theme.ts'

export default function Earnings() {
  const t = useT()
  const now = Date.now()
  const d = dayRange(now)
  const w = weekRange(now)
  const today = useQuery({ queryKey: keys.earnings(d.from, d.to), queryFn: () => api.earnings(d.from, d.to) })
  const week = useQuery({ queryKey: keys.earnings(w.from, w.to), queryFn: () => api.earnings(w.from, w.to) })
  const rides = (e?: { days: { rides: number }[] }) => (e ? e.days.reduce((s, x) => s + x.rides, 0) : 0)
  return (
    <Screen title={t('drv.earnings')}>
      <View className="flex-row gap-3">
        <Card className="flex-1 gap-1">
          <Txt size="caption" tone="muted">
            {t('drv.today')}
          </Txt>
          <Txt testID="earnings-today" size="heading">
            {peso(today.data?.total ?? 0)}
          </Txt>
          <Txt size="caption" tone="muted">
            {t('drv.rides', { n: rides(today.data) })}
          </Txt>
        </Card>
        <Card className="flex-1 gap-1">
          <Txt size="caption" tone="muted">
            {t('drv.week')}
          </Txt>
          <Txt size="heading">{peso(week.data?.total ?? 0)}</Txt>
          <Txt size="caption" tone="muted">
            {t('drv.rides', { n: rides(week.data) })}
          </Txt>
        </Card>
      </View>
      {(week.data?.days ?? [])
        .slice()
        .reverse()
        .map((x) => (
          <ListRow key={x.day} title={x.day} subtitle={t('drv.rides', { n: x.rides })} right={peso(x.total)} />
        ))}
    </Screen>
  )
}
