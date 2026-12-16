// Driver home (spec §14): online toggle and seats, offers with a countdown, rides with one big next action,
// the stop list, and walk-ins.
import type { BookingOut, OfferOut } from '@todago/contracts'
import { DEFAULT_FARE_CONFIG } from '@todago/core'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Banner, Button, Card, Txt } from '../../components/ui/index.ts'
import { DriverRideCard, OfferCard, StopRow } from '../../features/driver/cards.tsx'
import { liveOffers, moveStop } from '../../features/driver/offers.logic.ts'
import { useFixSender } from '../../features/driver/useFixSender.ts'
import { liveFare } from '../../features/driver/walkin.logic.ts'
import { CancelCard } from '../../features/ride/parts.tsx'
import { MapView, type MapMarker } from '../../features/map/MapView.tsx'
import { TourTarget } from '../../features/tour/TourTarget.tsx'
import { ApiFailure } from '../../lib/api/http.ts'
import type { ProgressEvent } from '../../lib/api/client.ts'
import { api, keys, queryClient } from '../../lib/app.ts'
import { faresQuery, todasQuery } from '../../lib/saved-data.ts'
import { errorMessage } from '../../lib/errors.ts'
import { km, peso } from '../../lib/format.ts'
import { applyRide } from '../../lib/live/LiveProvider.tsx'
import { dropOffer } from '../../lib/live/patches.ts'
import { useOnline } from '../../lib/online.ts'
import { useT } from '../../lib/theme.ts'

const codeOf = (e: unknown) => (e instanceof ApiFailure ? e.code : 'unknown')

export default function DriverHome() {
  const t = useT()
  const connected = useOnline()
  const state = useQuery({ queryKey: keys.driverState, queryFn: api.driverState })
  const online = state.data?.state.online ?? false
  const offers = useQuery({ queryKey: keys.offers, queryFn: api.offers, enabled: online })
  // The meter moves with each GPS fix but the server doesn't push it: re-read while a walk-in is running.
  const active = useQuery({
    queryKey: keys.active,
    queryFn: api.active,
    refetchInterval: (q) => (q.state.data?.items.some((b) => b.kind === 'WALK_IN' && b.status === 'on_trip') ? 10_000 : false),
  })
  const stops = useQuery({ queryKey: keys.stops, queryFn: api.stops, enabled: (active.data?.items.length ?? 0) > 0 })
  const fares = useQuery({ queryKey: ['fares'], queryFn: faresQuery, staleTime: 3_600_000 })
  const todas = useQuery({ queryKey: ['todas'], queryFn: todasQuery, staleTime: 3_600_000 })
  const { last, denied } = useFixSender(online)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState<string | null>(null)
  const [walkIn, setWalkIn] = useState(false)
  // Ticks only while offers are showing, so expired cards drop out on time.
  const [now, setNow] = useState(Date.now())
  const hasOffers = (offers.data?.items.length ?? 0) > 0
  useEffect(() => {
    if (!hasOffers) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [hasOffers])
  const open = liveOffers(offers.data?.items, now)

  const run = async (tag: string, fn: () => Promise<void>) => {
    setBusy(tag)
    setError(null)
    try {
      await fn()
    } catch (err) {
      setError(errorMessage(codeOf(err)))
      return codeOf(err)
    } finally {
      setBusy(null)
    }
  }

  const toggle = () =>
    run('online', async () => {
      const out = await api.setOnline(!online)
      queryClient.setQueryData(keys.driverState, out)
      if (!out.state.online) queryClient.setQueryData(keys.offers, { items: [] })
    })

  const removeOffer = (id: string) => queryClient.setQueryData<{ items: OfferOut[] }>(keys.offers, (old) => ({ items: dropOffer(old?.items, id) }))
  const accept = (o: OfferOut) =>
    run(o.bookingId, async () => {
      try {
        applyRide((await api.accept(o.bookingId)).booking)
      } finally {
        // Accepted, taken by someone else or expired: either way this card is done.
        removeOffer(o.bookingId)
        void queryClient.invalidateQueries({ queryKey: keys.driverState })
      }
    })
  const skip = (o: OfferOut) =>
    run(o.bookingId, async () => {
      removeOffer(o.bookingId)
      await api.skip(o.bookingId)
    })
  const progress = (b: BookingOut, e: ProgressEvent) => run(b.id, async () => applyRide((await api.progress(b.id, e)).booking))
  const cancel = (id: string, reason: string) =>
    run(id, async () => {
      applyRide((await api.cancel(id, reason)).booking)
      setCancelling(null)
    })
  const startWalkIn = () =>
    run('walkin', async () => {
      if (!last) throw new ApiFailure(409, 'no_recent_fix')
      applyRide((await api.walkIn(last)).booking)
      setWalkIn(false)
    })
  const reorder = (id: string, dir: -1 | 1) => {
    const order = moveStop((stops.data?.items ?? []).filter((s) => !s.doneAt).map((s) => s.id), id, dir)
    void run('stops', async () => {
      await api.stopOrder(order)
      await stops.refetch()
    })
  }

  const s = state.data?.state
  const rides = active.data?.items ?? []
  const openStops = (stops.data?.items ?? []).filter((x) => !x.doneAt)
  const cfg = fares.data?.config ?? DEFAULT_FARE_CONFIG
  const todaName = (id: string | null) => (id ? (todas.data?.items.find((x) => x.id === id)?.name ?? null) : null)
  const markers: MapMarker[] = [...(last ? [{ point: last, kind: 'trike' as const }] : []), ...openStops.map((x) => ({ point: x.point, kind: x.kind === 'pickup' ? ('pickup' as const) : ('dropoff' as const) }))]

  return (
    <SafeAreaView className="flex-1 bg-bg" edges={['top']}>
      {denied ? <Banner tone="error" text={t('drv.locationNeeded')} /> : null}
      <View className="h-44">{last || openStops.length ? <MapView centre={last ?? openStops[0]!.point} markers={markers} /> : <View className="flex-1 bg-surface" />}</View>
      <ScrollView contentContainerClassName="gap-4 p-5">
        <Card className="flex-row items-center justify-between gap-3">
          <TourTarget id="driver-zone" when={!!s} className="flex-1">
            <Txt testID="driver-status" weight="semibold">
              {online ? t('drv.online') : t('drv.offline')}
            </Txt>
            {s ? (
              <>
                <Txt testID="driver-zone" size="caption" tone="muted" numberOfLines={1}>
                  {s.zoneTodaId ? t('drv.zone', { name: todaName(s.zoneTodaId) ?? '…' }) : t('drv.noZone')}
                </Txt>
                <Txt size="caption" tone="muted">
                  {t('ride.seats', { used: s.capacityUsed, total: s.capacityTotal })}
                </Txt>
              </>
            ) : null}
          </TourTarget>
          <TourTarget id="driver-toggle" when={!!s}>
            <Button
              testID="driver-toggle"
              label={online ? t('drv.goOffline') : t('drv.goOnline')}
              variant={online ? 'secondary' : 'primary'}
              onPress={toggle}
              loading={busy === 'online'}
              disabled={!s || !connected}
              disabledReason={!connected ? t('app.offlineAction') : undefined}
              size="lg"
            />
          </TourTarget>
        </Card>
        {error ? <Txt tone="error">{error}</Txt> : null}

        {rides.map((b, i) =>
          cancelling === b.id ? (
            <CancelCard key={b.id} role="driver" busy={busy === b.id} onClose={() => setCancelling(null)} onCancel={(reason) => void cancel(b.id, reason)} />
          ) : (
            <DriverRideCard
              key={b.id}
              b={b}
              busy={busy === b.id}
              onAction={(e) => void progress(b, e)}
              onCancel={() => setCancelling(b.id)}
              tour={i === 0}
              meterText={b.kind === 'WALK_IN' && b.status === 'on_trip' ? t('drv.meter', { km: km(b.meterM ?? 0), fare: peso(liveFare(b.meterM, cfg, new Date())) }) : null}
            />
          ),
        )}

        {openStops.length > 1 ? (
          <TourTarget id="stops">
            <Card className="gap-1">
              <Txt weight="semibold">{t('drv.stops')}</Txt>
              {openStops.map((x, i) => (
                <StopRow key={x.id} s={x} next={i === 0} onUp={() => reorder(x.id, -1)} onDown={() => reorder(x.id, 1)} />
              ))}
            </Card>
          </TourTarget>
        ) : null}

        {online ? (
          <>
            <Txt size="section">{t('drv.offers')}</Txt>
            {open.length === 0 ? <Txt tone="muted">{t('drv.noOffers')}</Txt> : null}
            {open.map((o, i) => (
              <TourTarget key={o.bookingId} id="offer" when={i === 0}>
                <OfferCard
                  o={o}
                  todaName={todaName(o.todaId)}
                  seats={{ used: s?.capacityUsed ?? 0, total: s?.capacityTotal ?? 4 }}
                  busy={busy === o.bookingId}
                  onAccept={() => void accept(o)}
                  onSkip={() => void skip(o)}
                />
              </TourTarget>
            ))}
            {walkIn ? (
              <Card className="gap-3">
                <Txt weight="semibold">{t('drv.walkIn')}</Txt>
                <Txt tone="muted">{t('drv.meter', { km: '0.0', fare: peso(liveFare(null, cfg, new Date())) })}</Txt>
                <View className="flex-row gap-2">
                  <Button className="flex-1" label={t('app.cancel')} variant="ghost" onPress={() => setWalkIn(false)} />
                  <Button className="flex-[2]" testID="walkin-start" label={t('drv.startMeter')} onPress={() => void startWalkIn()} loading={busy === 'walkin'} size="lg" />
                </View>
              </Card>
            ) : (
              <TourTarget id="walkin">
                <Button testID="walkin" label={t('drv.walkIn')} variant="secondary" onPress={() => setWalkIn(true)} size="lg" />
              </TourTarget>
            )}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  )
}
