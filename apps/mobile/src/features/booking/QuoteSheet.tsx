// The quote (spec §14): ride type, party size, route options, the server's price with any discount, payment, Book.
import type { QuoteOut } from '@todago/contracts'
import { Pressable, View } from 'react-native'
import { Badge, Button, Segmented, Sheet, Txt } from '../../components/ui/index.ts'
import { km, peso } from '../../lib/format.ts'
import { useT } from '../../lib/theme.ts'
import { TourTarget } from '../tour/TourTarget.tsx'
import { discountLine } from './booking.logic.ts'

export type RideKind = 'CLASSIC' | 'GROUP' | 'SOLO'

export interface QuoteChoice {
  kind: RideKind
  party: number
  option: number
  payment: 'cash' | 'gcash'
}

export function QuoteSheet({
  quote,
  loading,
  error,
  choice,
  onChoice,
  onBook,
  booking,
  todaName,
  discountKind,
  canBook,
  cannotBookReason,
  onBack,
}: {
  quote: QuoteOut | null
  loading: boolean
  error: string | null
  choice: QuoteChoice
  onChoice: (c: QuoteChoice) => void
  onBook: () => void
  booking: boolean
  todaName: string | null
  discountKind: string | null
  canBook: boolean
  cannotBookReason?: string
  onBack: () => void
}) {
  const t = useT()
  const opt = quote?.options[choice.option] ?? quote?.options[0]
  const disc = opt ? discountLine(opt.fare, discountKind) : null
  return (
    <Sheet>
      <View className="flex-row items-center justify-between">
        <Button label={`‹ ${t('app.back')}`} variant="ghost" onPress={onBack} />
        {quote ? <Badge label={todaName ? t('book.todaLine', { name: todaName }) : t('book.anyToda')} /> : null}
      </View>
      <TourTarget id="ride-types">
        <Segmented<RideKind>
          options={[
            { value: 'CLASSIC', label: t('book.classic'), hint: t('book.classicHint') },
            { value: 'GROUP', label: t('book.group'), hint: t('book.groupHint') },
            { value: 'SOLO', label: t('book.solo'), hint: t('book.soloHint') },
          ]}
          value={choice.kind}
          onChange={(kind) => onChoice({ ...choice, kind, option: 0, party: kind === 'GROUP' ? Math.max(2, choice.party) : 1 })}
        />
      </TourTarget>
      {choice.kind === 'GROUP' ? (
        <View className="flex-row items-center justify-between">
          <Txt weight="medium">{t('book.party')}</Txt>
          <View className="flex-row items-center gap-2">
            {[2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                testID={`party-${n}`}
                accessibilityRole="radio"
                accessibilityLabel={String(n)}
                accessibilityState={{ selected: choice.party === n }}
                onPress={() => onChoice({ ...choice, party: n })}
                className={`h-12 w-12 items-center justify-center rounded-xl border ${choice.party === n ? 'border-primary bg-primary/10' : 'border-line'}`}
              >
                <Txt weight="semibold">{n}</Txt>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      {quote && quote.options.length > 1 ? (
        <View className="gap-2">
          {quote.options.map((o, i) => (
            <Pressable
              key={o.index}
              testID={`route-${i}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: choice.option === i }}
              accessibilityLabel={i === 0 ? t('book.usual') : t('book.via', { street: o.via ?? '' })}
              onPress={() => onChoice({ ...choice, option: i })}
              className={`min-h-[48px] flex-row items-center justify-between rounded-xl border px-4 ${choice.option === i ? 'border-primary bg-primary/10' : 'border-line'}`}
            >
              <Txt size="caption" weight="medium" className="flex-1" numberOfLines={1}>
                {i === 0 ? t('book.usual') : t('book.via', { street: o.via ?? '' })} · {t('book.distance', { km: km(o.distanceM) })}
              </Txt>
              <Txt weight="semibold">{peso(o.fare.total)}</Txt>
            </Pressable>
          ))}
        </View>
      ) : null}
      <TourTarget id="fare" when={!!opt} className="flex-row items-end justify-between">
        <View className="gap-0.5">
          <Txt size="caption" tone="muted">
            {opt ? `${t('book.distance', { km: km(opt.distanceM) })} · ${choice.payment === 'cash' ? t('book.cash') : t('book.gcash')}` : t('app.loading')}
          </Txt>
          {disc ? (
            <Txt size="caption" tone="primary" weight="semibold">
              {disc}
            </Txt>
          ) : null}
        </View>
        <Txt testID="fare-total" size="heading">
          {opt ? peso(opt.fare.total) : '—'}
        </Txt>
      </TourTarget>
      <TourTarget id="payment">
        <Segmented<'cash' | 'gcash'>
          options={[
            { value: 'cash', label: t('book.cash') },
            { value: 'gcash', label: t('book.gcash') },
          ]}
          value={choice.payment}
          onChange={(payment) => onChoice({ ...choice, payment })}
        />
      </TourTarget>
      {error ? <Txt tone="error">{error}</Txt> : null}
      <TourTarget id="book" when={!!quote}>
        <Button testID="book" label={t('book.book')} onPress={onBook} loading={booking || loading} disabled={!quote || !canBook} disabledReason={cannotBookReason} size="lg" />
      </TourTarget>
    </Sheet>
  )
}
