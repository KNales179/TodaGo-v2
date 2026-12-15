// The passenger's live ride (spec §14): one stepper, the driver, chat and call, cancel, pay and rate.
import type { LngLat } from '@todago/core'
import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Button, Txt } from '../../../components/ui/index.ts'
import { MapView, type MapMarker } from '../../../features/map/MapView.tsx'
import { rideLocal, rideView, type RideLocal } from '../../../features/ride/ride.logic.ts'
import { CancelCard, FareLine, PayCard, PersonCard, RateCard, RideSteps } from '../../../features/ride/parts.tsx'
import { TourTarget } from '../../../features/tour/TourTarget.tsx'
import { ApiFailure } from '../../../lib/api/http.ts'
import { api, keys } from '../../../lib/app.ts'
import { errorMessage } from '../../../lib/errors.ts'
import { applyRide, rideQuery } from '../../../lib/live/LiveProvider.tsx'
import { useT } from '../../../lib/theme.ts'

export default function PassengerRide() {
  const t = useT()
  const { id } = useLocalSearchParams<{ id: string }>()
  const ride = useQuery(rideQuery(id))
  const trike = useQuery<LngLat | null>({ queryKey: keys.trike(id), queryFn: () => null, enabled: false })
  const [stored, setStored] = useState<RideLocal | null>(null)
  const [busy, setBusy] = useState(false)
  // Rated, cancel card and error belong to this ride only; a new id starts fresh.
  const { rated, cancelling, error } = rideLocal(stored, id)
  const patch = (p: Partial<RideLocal>) => setStored((s) => ({ ...rideLocal(s, id), ...p }))
  const setRated = (rated: boolean) => patch({ rated })
  const setCancelling = (cancelling: boolean) => patch({ cancelling })
  const setError = (error: string | null) => patch({ error })

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (err) {
      const code = err instanceof ApiFailure ? err.code : 'unknown'
      if (code === 'already_rated') setRated(true)
      else setError(errorMessage(code))
    } finally {
      setBusy(false)
    }
  }

  const b = ride.data?.booking
  if (!b) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center gap-4 bg-bg px-6">
        <Txt tone={ride.error ? 'error' : 'muted'}>{ride.error ? errorMessage(ride.error instanceof ApiFailure ? ride.error.code : 'unknown') : t('app.loading')}</Txt>
        {ride.error ? <Button label={t('app.retry')} onPress={() => void ride.refetch()} /> : null}
      </SafeAreaView>
    )
  }

  const v = rideView(b, 'passenger', Date.now())
  const markers: MapMarker[] = [
    { point: b.pickup.point, kind: 'pickup' },
    { point: b.dropoff.point, kind: 'dropoff' },
    ...(trike.data ? [{ point: trike.data, kind: 'trike' as const }] : []),
  ]
  const finished = b.status === 'cancelled' || b.status === 'expired' || (b.status === 'completed' && rated)

  return (
    <View className="flex-1 bg-bg">
      <View className="h-[40%]">
        <MapView centre={b.pickup.point} lines={[{ coords: b.route, role: 'route' }]} markers={markers} />
      </View>
      <SafeAreaView edges={['bottom']} className="flex-1">
        <ScrollView contentContainerClassName="gap-4 p-5">
          <Txt testID="ride-title" size="section" accessibilityLiveRegion="polite">
            {t(v.titleKey)}
          </Txt>
          {v.step !== null ? (
            <TourTarget id="ride-steps">
              <RideSteps step={v.step} />
            </TourTarget>
          ) : null}
          {b.status === 'expired' ? <Txt tone="muted">{t('ride.expiredBody')}</Txt> : null}
          {b.status === 'cancelled' && b.cancelReason ? <Txt tone="muted">{b.cancelReason}</Txt> : null}
          {b.driver ? (
            <TourTarget id="driver-card">
              <PersonCard person={b.driver} driver={b.driver} bookingId={b.id} canChat={v.canChat} />
            </TourTarget>
          ) : null}
          <FareLine b={b} />
          {b.status === 'awaiting_payment' ? (
            <TourTarget id="pay">
              <PayCard b={b} busy={busy} onPaid={() => run(async () => applyRide((await api.paid(b.id)).booking))} />
            </TourTarget>
          ) : null}
          {v.primary === 'rate' && !rated ? (
            <RateCard
              busy={busy}
              onSkip={() => setRated(true)}
              onRate={(stars, comment) =>
                run(async () => {
                  await api.rate(b.id, stars, comment || undefined)
                  setRated(true)
                })
              }
            />
          ) : null}
          {b.status === 'completed' && rated ? <Txt tone="primary">{t('ride.rateThanks')}</Txt> : null}
          {error ? <Txt tone="error">{error}</Txt> : null}
          {cancelling ? (
            <CancelCard role="passenger" busy={busy} onClose={() => setCancelling(false)} onCancel={(reason) => run(async () => applyRide((await api.cancel(b.id, reason)).booking))} />
          ) : v.canCancel ? (
            <Button testID="ride-cancel" label={t('ride.cancel')} variant="ghost" onPress={() => setCancelling(true)} />
          ) : null}
          {finished ? <Button testID="ride-again" label={b.status === 'expired' ? t('app.retry') : t('ride.again')} onPress={() => router.replace('/passenger')} size="lg" /> : null}
        </ScrollView>
      </SafeAreaView>
    </View>
  )
}
