// Pieces of the ride screens: the steps, the driver card, paying, rating and cancelling.
import type { BookingOut, DriverCardOut, PersonOut } from '@todago/contracts'
import { router } from 'expo-router'
import { useState } from 'react'
import { Linking, View } from 'react-native'
import { Badge, Button, Card, Input, Segmented, Stars, Stepper, Txt } from '../../components/ui/index.ts'
import { peso } from '../../lib/format.ts'
import { useT } from '../../lib/theme.ts'

export function RideSteps({ step }: { step: number }) {
  const t = useT()
  return <Stepper current={step} steps={[t('ride.stepRequested'), t('ride.stepOnTheWay'), t('ride.stepArrived'), t('ride.stepTrip'), t('ride.stepDone')]} />
}

export function PersonCard({ person, driver, bookingId, canChat }: { person: PersonOut; driver?: DriverCardOut | null; bookingId: string; canChat: boolean }) {
  const t = useT()
  return (
    <Card className="gap-3">
      <View className="flex-row items-center justify-between">
        <View className="flex-1 gap-0.5">
          <Txt weight="semibold">{person.name}</Txt>
          {driver ? (
            <Txt size="caption" tone="muted">
              {[driver.trikeColor, driver.plate, driver.rating != null ? `★ ${driver.rating.toFixed(1)}` : null].filter(Boolean).join(' · ')}
            </Txt>
          ) : null}
        </View>
      </View>
      <View className="flex-row gap-2">
        <Button className="flex-1" testID="ride-chat" label={t('ride.chat')} variant="secondary" disabled={!canChat} onPress={() => router.push(`/chat/${bookingId}`)} />
        <Button className="flex-1" testID="ride-call" label={t('ride.call')} variant="secondary" onPress={() => void Linking.openURL(`tel:${person.phone}`)} />
      </View>
    </Card>
  )
}

export function FareLine({ b }: { b: BookingOut }) {
  const t = useT()
  if (!b.fare) return null
  return (
    <View className="flex-row items-center justify-between">
      <Txt tone="muted">
        {t('ride.fare')} · {b.payment.method === 'gcash' ? t('book.gcash') : t('book.cash')}
      </Txt>
      <Txt size="section">{peso(b.fare.total)}</Txt>
    </View>
  )
}

export function PayCard({ b, onPaid, busy }: { b: BookingOut; onPaid: () => void; busy: boolean }) {
  const t = useT()
  const amount = b.fare ? peso(b.fare.total) : '—'
  if (b.payment.method === 'cash') return <Txt weight="medium">{t('ride.payCash', { amount })}</Txt>
  return (
    <Card className="gap-3">
      <Txt weight="medium">{t('ride.payGcash', { amount, number: b.payment.gcashNumber ?? '—' })}</Txt>
      {b.payment.claimedAt ? (
        <Badge label={b.payment.confirmedAt ? t('ride.paidDone') : t('ride.paidWaiting')} tone={b.payment.confirmedAt ? 'good' : 'warn'} />
      ) : (
        <Button testID="ride-paid" label={t('ride.paid')} onPress={onPaid} loading={busy} size="lg" />
      )}
    </Card>
  )
}

export function RateCard({ onRate, onSkip, busy }: { onRate: (stars: number, comment: string) => void; onSkip: () => void; busy: boolean }) {
  const t = useT()
  const [stars, setStars] = useState(0)
  const [comment, setComment] = useState('')
  return (
    <Card className="gap-3">
      <Txt size="section" className="text-center">
        {t('ride.rate')}
      </Txt>
      <Stars value={stars} onChange={setStars} label={t('ride.rate')} />
      <Input label={t('ride.rateComment')} value={comment} onChangeText={setComment} maxLength={500} />
      <View className="flex-row gap-2">
        <Button className="flex-1" label={t('app.skip')} variant="ghost" onPress={onSkip} />
        <Button className="flex-1" testID="rate-send" label={t('app.send')} onPress={() => onRate(stars, comment.trim())} disabled={stars === 0} loading={busy} />
      </View>
    </Card>
  )
}

type Reason = 'changed' | 'wait' | 'noshow' | 'other'

export function CancelCard({ role, onCancel, onClose, busy }: { role: 'passenger' | 'driver'; onCancel: (reason: string) => void; onClose: () => void; busy: boolean }) {
  const t = useT()
  const [reason, setReason] = useState<Reason>('changed')
  const [other, setOther] = useState('')
  const options: { value: Reason; label: string }[] = [
    { value: 'changed', label: t('ride.reasonChanged') },
    role === 'driver' ? { value: 'noshow', label: t('ride.reasonNoShow') } : { value: 'wait', label: t('ride.reasonWait') },
    { value: 'other', label: t('ride.reasonOther') },
  ]
  const text = reason === 'other' ? other.trim() : options.find((o) => o.value === reason)!.label
  return (
    <Card className="gap-3">
      <Txt weight="semibold">{t('ride.cancelReason')}</Txt>
      <Segmented<Reason> options={options} value={reason} onChange={setReason} />
      {reason === 'other' ? <Input label={t('ride.reasonOther')} value={other} onChangeText={setOther} maxLength={300} /> : null}
      <View className="flex-row gap-2">
        <Button className="flex-1" label={t('app.back')} variant="ghost" onPress={onClose} />
        <Button className="flex-1" testID="cancel-confirm" label={t('ride.cancel')} variant="danger" onPress={() => onCancel(text)} disabled={!text} loading={busy} />
      </View>
    </Card>
  )
}
