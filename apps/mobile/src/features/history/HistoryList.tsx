// Ride history for both sides (spec §14), paged by ride id.
import { useInfiniteQuery } from '@tanstack/react-query'
import { FlatList } from 'react-native'
import { Button, ListRow, Screen, Txt } from '../../components/ui/index.ts'
import { api, keys } from '../../lib/app.ts'
import { peso } from '../../lib/format.ts'
import { useT } from '../../lib/theme.ts'

export function HistoryList() {
  const t = useT()
  const q = useInfiniteQuery({
    queryKey: keys.history,
    queryFn: ({ pageParam }) => api.history(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next ?? undefined,
  })
  const items = q.data?.pages.flatMap((p) => p.items) ?? []
  return (
    <Screen title={t('nav.history')} scroll={false}>
      <FlatList
        data={items}
        keyExtractor={(b) => b.id}
        onRefresh={() => void q.refetch()}
        refreshing={q.isRefetching}
        renderItem={({ item: b }) => (
          <ListRow
            title={`${b.pickup.label} → ${b.dropoff?.label ?? '…'}`}
            subtitle={`${new Date(b.requestedAt).toLocaleString()} · ${t(`ride.${b.status}`)}`}
            right={b.fare ? peso(b.fare.total) : undefined}
          />
        )}
        ListEmptyComponent={q.isLoading ? <Txt tone="muted">{t('app.loading')}</Txt> : <Txt tone="muted">{t('app.empty')}</Txt>}
        ListFooterComponent={q.hasNextPage ? <Button label={t('app.more')} variant="ghost" onPress={() => void q.fetchNextPage()} loading={q.isFetchingNextPage} /> : undefined}
      />
    </Screen>
  )
}
