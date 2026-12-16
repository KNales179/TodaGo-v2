// Passenger home (spec §14): the map with "Where to?", then the quote and Book. A ride already going opens instead.
import type { Place } from '@todago/contracts'
import type { LngLat } from '@todago/core'
import { useQuery } from '@tanstack/react-query'
import { Redirect, router } from 'expo-router'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Button, Sheet, Txt } from '../../components/ui/index.ts'
import { bookErrorAction, type PlaceResult } from '../../features/booking/booking.logic.ts'
import { QuoteSheet, type QuoteChoice } from '../../features/booking/QuoteSheet.tsx'
import { WhereTo } from '../../features/booking/WhereTo.tsx'
import { MapView, type MapLine, type MapMarker } from '../../features/map/MapView.tsx'
import { TourTarget } from '../../features/tour/TourTarget.tsx'
import { ApiFailure } from '../../lib/api/http.ts'
import { api, keys } from '../../lib/app.ts'
import { todasQuery } from '../../lib/saved-data.ts'
import { errorMessage } from '../../lib/errors.ts'
import { applyRide } from '../../lib/live/LiveProvider.tsx'
import { useMyLocation } from '../../lib/location.ts'
import { useOnline } from '../../lib/online.ts'
import { useT } from '../../lib/theme.ts'

const LUCENA: LngLat = [121.6172, 13.9318]
const codeOf = (e: unknown) => (e instanceof ApiFailure ? e.code : 'unknown')

export default function PassengerHome() {
  const t = useT()
  const online = useOnline()
  const loc = useMyLocation()
  const active = useQuery({ queryKey: keys.active, queryFn: api.active })
  const me = useQuery({ queryKey: keys.me, queryFn: api.me })
  const todas = useQuery({ queryKey: ['todas'], queryFn: todasQuery, staleTime: 3_600_000 })
  const [from, setFrom] = useState<Place | null>(null)
  const [to, setTo] = useState<Place | null>(null)
  const [picking, setPicking] = useState<'from' | 'to' | null>(null)
  const [choice, setChoice] = useState<QuoteChoice>({ kind: 'CLASSIC', party: 1, option: 0, payment: 'cash' })
  const [booking, setBooking] = useState(false)
  const [bookError, setBookError] = useState<string | null>(null)

  const pickup: Place | null = from ?? (loc.point ? { point: loc.point, label: t('book.myLocation') } : null)
  const quote = useQuery({
    queryKey: ['quote', pickup?.point, to?.point, choice.kind, choice.party],
    queryFn: () => api.quote({ pickup: pickup!, dropoff: to!, bookingType: choice.kind, ...(choice.kind === 'GROUP' ? { partySize: choice.party } : {}) }),
    enabled: !!pickup && !!to,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })

  const current = active.data?.items[0]
  if (current) return <Redirect href={`/passenger/ride/${current.id}`} />

  const pick = (r: PlaceResult | 'me') => {
    const place = r === 'me' ? null : { point: r.point, label: r.label }
    if (picking === 'from') setFrom(place)
    else if (place) setTo(place)
    setPicking(null)
    setBookError(null)
    setChoice((c) => ({ ...c, option: 0 }))
  }

  const q = quote.data ?? null
  const opt = q?.options[choice.option] ?? q?.options[0]
  const disc = me.data?.passenger?.discount
  const discountKind = disc?.status === 'approved' && disc.kind ? t(`prof.${disc.kind}`) : null
  const todaName = q?.todaId ? (todas.data?.items.find((x) => x.id === q.todaId)?.name ?? null) : null

  const book = async () => {
    if (!q || !opt) return
    setBooking(true)
    setBookError(null)
    try {
      const out = await api.book({ quoteId: q.quoteId, optionIndex: opt.index, payment: choice.payment, expectTotal: opt.fare.total })
      applyRide(out.booking)
      router.replace(`/passenger/ride/${out.booking.id}`)
    } catch (err) {
      const code = codeOf(err)
      const action = bookErrorAction(code)
      setBookError(errorMessage(code))
      if (action === 'requote') void quote.refetch()
      if (action === 'open_active') void active.refetch()
    } finally {
      setBooking(false)
    }
  }

  const lines: MapLine[] = q ? q.options.map((o, i) => ({ coords: o.coords, role: i === choice.option ? 'route' : 'alt' })) : []
  // The chosen route is drawn last, on top.
  lines.sort((a, b) => (a.role === 'route' ? 1 : 0) - (b.role === 'route' ? 1 : 0))
  const markers: MapMarker[] = [
    ...(loc.point ? [{ point: loc.point, kind: 'me' as const }] : []),
    ...(from ? [{ point: from.point, kind: 'pickup' as const }] : []),
    ...(to ? [{ point: to.point, kind: 'dropoff' as const }] : []),
  ]

  return (
    <View className="flex-1 bg-bg">
      <MapView centre={pickup?.point ?? LUCENA} lines={lines} markers={markers} />
      {to ? (
        <QuoteSheet
          quote={q}
          loading={quote.isFetching}
          error={bookError ?? (quote.error ? errorMessage(codeOf(quote.error)) : null)}
          choice={choice}
          onChoice={setChoice}
          onBook={book}
          booking={booking}
          todaName={todaName}
          discountKind={discountKind}
          canBook={online}
          cannotBookReason={online ? undefined : t('app.offlineAction')}
          onBack={() => setTo(null)}
        />
      ) : (
        <Sheet>
          <SafeAreaView edges={[]} className="gap-3">
            <Pressable testID="pick-from" accessibilityRole="button" accessibilityLabel={t('book.from')} onPress={() => setPicking('from')} className="min-h-[48px] justify-center">
              <Txt size="caption" tone="muted">
                {t('book.from')}
              </Txt>
              <Txt weight="medium" numberOfLines={1}>
                {pickup?.label ?? (loc.status === 'locating' ? t('book.locating') : t('book.noLocation'))}
              </Txt>
            </Pressable>
            <TourTarget id="where-to" when={!picking}>
              <Button testID="where-to" label={t('book.whereTo')} onPress={() => setPicking('to')} size="lg" />
            </TourTarget>
          </SafeAreaView>
        </Sheet>
      )}
      {picking ? (
        <WhereTo
          title={picking === 'from' ? t('book.from') : t('book.to')}
          near={pickup?.point ?? loc.point}
          allowMyLocation={picking === 'from' && !!loc.point}
          onPick={pick}
          onClose={() => setPicking(null)}
        />
      ) : null}
    </View>
  )
}
