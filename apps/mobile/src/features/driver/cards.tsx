// The driver's offer cards (with their countdown) and ride cards (with the one next action).
import type { BookingOut, OfferOut, StopOut } from '@todago/contracts'
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { Badge, Button, Card, Txt } from '../../components/ui/index.ts'
import { km, peso } from '../../lib/format.ts'
import { useT } from '../../lib/theme.ts'
import { rideView } from '../ride/ride.logic.ts'
import { PersonCard } from '../ride/parts.tsx'
import { offerExpired, secondsLeft } from './offers.logic.ts'
import { TourTarget } from '../tour/TourTarget.tsx'

const KIND_KEY = { CLASSIC: 'book.classic', GROUP: 'book.group', SOLO: 'book.solo', WALK_IN: 'drv.walkIn' } as const

function useNow(everyMs: number) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(id)
  }, [everyMs])
  return now
}

export function OfferCard({ o, todaName, seats, onAccept, onSkip, busy }: { o: OfferOut; todaName: string | null; seats: { used: number; total: number }; onAccept: () => void; onSkip: () => void; busy: boolean }) {
  const t = useT()
  const now = useNow(1000)
  const expired = offerExpired(o.expiresAt, now)
  return (
    <Card className="gap-2">
      <View className="flex-row items-center justify-between">
        <Txt weight="semibold">{t('drv.offer', { kind: t(KIND_KEY[o.kind]) })}</Txt>
        <Badge label={expired ? t('drv.expired') : t('drv.expiresIn', { s: secondsLeft(o.expiresAt, now) })} tone={expired ? 'bad' : 'warn'} />
      </View>
      {todaName ? (
        <Txt size="caption" tone="muted">
          {t('book.todaLine', { name: todaName })}
        </Txt>
      ) : null}
      <Txt size="caption" tone="muted">
        {t('drv.pickup')}
      </Txt>
      <Txt weight="medium">{o.pickup.label}</Txt>
      <Txt size="caption" tone="muted">
        {t('drv.dropoff')} · {t('book.distance', { km: km(o.distanceM) })}
      </Txt>
      <Txt weight="medium">{o.dropoff.label}</Txt>
      <View className="flex-row items-center justify-between">
        <Txt size="caption" tone="muted">
          {t('ride.seats', { used: seats.used + o.seats, total: seats.total })} · {o.payment === 'gcash' ? t('book.gcash') : t('book.cash')}
        </Txt>
        <Txt size="section">{peso(o.fareTotal)}</Txt>
      </View>
      <View className="flex-row gap-2">
        <Button className="flex-1" testID={`offer-skip-${o.bookingId}`} label={t('drv.skip')} variant="secondary" onPress={onSkip} disabled={busy} size="lg" />
        <Button className="flex-[2]" testID={`offer-accept-${o.bookingId}`} label={expired ? t('drv.expired') : t('drv.accept')} onPress={onAccept} disabled={expired} loading={busy} size="lg" />
      </View>
    </Card>
  )
}

const ACTION_KEY = { arrive: 'drv.arrive', board: 'drv.board', drop_off: 'drv.dropOff', confirm_paid: 'drv.confirmPaid' } as const

export function DriverRideCard({ b, onAction, onCancel, busy, meterText, tour = false }: { b: BookingOut; onAction: (e: keyof typeof ACTION_KEY) => void; onCancel: () => void; busy: boolean; meterText?: string | null; tour?: boolean }) {
  const t = useT()
  const v = rideView(b, 'driver', Date.now())
  const action = v.primary && v.primary in ACTION_KEY ? (v.primary as keyof typeof ACTION_KEY) : null
  return (
    <Card className="gap-3">
      <View className="flex-row items-center justify-between">
        <Txt weight="semibold">{t(v.titleKey)}</Txt>
        <Badge label={t(KIND_KEY[b.kind])} />
      </View>
      <Txt size="caption" tone="muted" numberOfLines={2}>
        {b.pickup.label} → {b.dropoff?.label ?? '…'}
      </Txt>
      {meterText ? <Txt weight="semibold">{meterText}</Txt> : b.fare ? <Txt weight="semibold">{peso(b.fare.total)}</Txt> : null}
      {b.passenger && b.kind !== 'WALK_IN' ? <PersonCard person={b.passenger} bookingId={b.id} canChat={v.canChat} /> : null}
      {action ? (
        <TourTarget id="ride-action" when={tour}>
          <Button testID={`ride-action-${action}`} label={t(ACTION_KEY[action])} onPress={() => onAction(action)} loading={busy} size="lg" />
        </TourTarget>
      ) : null}
      {v.canCancel ? <Button label={t('ride.cancel')} variant="ghost" onPress={onCancel} disabled={busy} /> : null}
    </Card>
  )
}

export function StopRow({ s, next, onUp, onDown }: { s: StopOut; next: boolean; onUp: () => void; onDown: () => void }) {
  const t = useT()
  return (
    <View className={`min-h-[56px] flex-row items-center gap-2 rounded-xl px-3 py-2 ${next ? 'bg-primary/10' : ''}`}>
      <View className="flex-1">
        <Txt size="caption" tone={next ? 'primary' : 'muted'} weight="semibold">
          {next ? t('drv.nextStop') : s.kind === 'pickup' ? t('drv.pickup') : t('drv.dropoff')}
        </Txt>
        <Txt weight="medium" numberOfLines={1}>
          {s.label}
        </Txt>
      </View>
      <Button label="↑" a11y={t('drv.up')} variant="ghost" onPress={onUp} />
      <Button label="↓" a11y={t('drv.down')} variant="ghost" onPress={onDown} />
    </View>
  )
}
