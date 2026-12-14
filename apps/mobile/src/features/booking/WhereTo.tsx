// The place search sheet: saved places first, then the town's places, all searched on the phone.
import type { LngLat } from '@todago/core'
import { useMemo, useState, useSyncExternalStore } from 'react'
import { FlatList, View } from 'react-native'
import { Button, Input, ListRow, Txt } from '../../components/ui/index.ts'
import { getSearch } from '../../lib/pack/town-store.ts'
import { getPrefs, subscribePrefs } from '../../lib/prefs.ts'
import { useT } from '../../lib/theme.ts'
import { searchPlaces, type PlaceResult } from './booking.logic.ts'

export function WhereTo({ title, near, onPick, onClose, allowMyLocation }: { title: string; near: LngLat | null; onPick: (r: PlaceResult | 'me') => void; onClose: () => void; allowMyLocation?: boolean }) {
  const t = useT()
  const [q, setQ] = useState('')
  const saved = useSyncExternalStore(subscribePrefs, () => getPrefs().saved)
  const results = useMemo(() => searchPlaces(getSearch(), saved, q, near), [q, saved, near])
  return (
    <View className="absolute inset-0 gap-3 bg-bg px-5 pt-14">
      <View className="flex-row items-center justify-between">
        <Txt size="section">{title}</Txt>
        <Button label={t('app.close')} variant="ghost" onPress={onClose} />
      </View>
      <Input testID="search-input" label={t('book.searchHint')} value={q} onChangeText={setQ} autoFocus returnKeyType="search" />
      {allowMyLocation ? <ListRow testID="pick-me" title={t('book.myLocation')} onPress={() => onPick('me')} /> : null}
      <FlatList
        data={results}
        keyExtractor={(r, i) => `${r.source}${i}${r.label}`}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item, index }) => <ListRow testID={`result-${index}`} title={item.label} subtitle={item.sub} onPress={() => onPick(item)} />}
        ListEmptyComponent={q.trim() ? <Txt tone="muted">{t('app.empty')}</Txt> : undefined}
      />
    </View>
  )
}
