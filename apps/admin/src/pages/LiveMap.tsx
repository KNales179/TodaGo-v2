// The live map (spec §15): online drivers and active rides over the town map, polled every 5 s.
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useApi } from '../app/context.tsx'
import { Badge, Card, ErrorBox, PageHeader } from '../components/ui.tsx'
import { MapCanvas, type Overlay } from '../features/map/MapCanvas.tsx'
import { driversGeo, ridesGeo, TRIKE_COLORS } from '../features/map/map.logic.ts'
import { brand } from '@todago/config'
import { ago } from '../lib/format.ts'

type Picked = { kind: 'driver'; id: string } | { kind: 'ride'; id: string } | null

export function LiveMap() {
  const api = useApi()
  const q = useQuery({ queryKey: ['live'], queryFn: () => api.live(), refetchInterval: 5000 })
  const [picked, setPicked] = useState<Picked>(null)
  const data = q.data ?? { drivers: [], rides: [] }

  const overlays = useMemo<Overlay[]>(
    () => [
      { id: 'rides', kind: 'line', data: ridesGeo(data.rides), paint: { 'line-color': brand.colors.light.primary, 'line-width': 3, 'line-dasharray': [2, 1] } },
      {
        id: 'drivers',
        kind: 'circle',
        data: driversGeo(data.drivers),
        paint: { 'circle-radius': 8, 'circle-color': ['match', ['get', 'color'], 'green', TRIKE_COLORS.green, TRIKE_COLORS.yellow], 'circle-stroke-color': brand.colors.light.ink, 'circle-stroke-width': 2 },
      },
    ],
    [data],
  )

  const driver = picked?.kind === 'driver' ? data.drivers.find((d) => d.accountId === picked.id) : undefined
  const ride = picked?.kind === 'ride' ? data.rides.find((r) => r.id === picked.id) : undefined

  return (
    <>
      <PageHeader title="Live map" sub={`${data.drivers.length} drivers online · ${data.rides.length} active rides · updates every 5 s`} />
      {q.isError ? <ErrorBox error={q.error} onRetry={() => void q.refetch()} /> : null}
      <div className="grid gap-4 lg:grid-cols-[1fr_280px]" data-tour="live-map">
        <MapCanvas
          label="Live map of drivers and rides"
          overlays={overlays}
          onFeatureClick={(layer, p) => setPicked(layer === 'drivers' ? { kind: 'driver', id: String(p.accountId) } : { kind: 'ride', id: String(p.id) })}
          onMapClick={() => setPicked(null)}
        />
        <Card title={driver ? 'Driver' : ride ? 'Ride' : 'Details'}>
          {driver ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-body">
              <dt className="text-muted">Name</dt>
              <dd>{driver.name}</dd>
              <dt className="text-muted">Plate</dt>
              <dd>{driver.plate}</dd>
              <dt className="text-muted">Trike</dt>
              <dd className="capitalize">{driver.trikeColor}</dd>
              <dt className="text-muted">Seats</dt>
              <dd>
                {driver.capacityUsed} of {driver.capacityTotal}
              </dd>
              <dt className="text-muted">Seen</dt>
              <dd>{ago(driver.lastSeenAt)}</dd>
            </dl>
          ) : ride ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-body">
              <dt className="text-muted">Status</dt>
              <dd>
                <Badge>{ride.status.replace('_', ' ')}</Badge>
              </dd>
              <dt className="text-muted">From</dt>
              <dd>{ride.pickup.label}</dd>
              <dt className="text-muted">To</dt>
              <dd>{ride.dropoff?.label ?? '—'}</dd>
            </dl>
          ) : (
            <p className="text-body text-muted">Click a trike or a ride line to see it here.</p>
          )}
        </Card>
      </div>
    </>
  )
}
