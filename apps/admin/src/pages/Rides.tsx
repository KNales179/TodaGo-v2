// Rides (spec §15): filter by status, open a ride to replay its events, and cancel an active one with a reason.
import type { BookingEventOut, BookingOut } from '@todago/contracts'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useApi } from '../app/context.tsx'
import { ActionError, useAction } from '../components/actions.tsx'
import { Badge, Button, Dialog, ErrorBox, Field, PageHeader, QueryView, Spinner, Table, td } from '../components/ui.tsx'
import { peso, when } from '../lib/format.ts'

const STATUSES = ['requested', 'assigned', 'arrived', 'on_trip', 'awaiting_payment', 'completed', 'expired', 'cancelled'] as const
const ACTIVE = new Set<string>(['requested', 'assigned', 'arrived', 'on_trip', 'awaiting_payment'])
const STATUS: Record<string, string> = {
  requested: 'Requested',
  assigned: 'Driver on the way',
  arrived: 'Driver arrived',
  on_trip: 'On trip',
  awaiting_payment: 'Awaiting payment',
  completed: 'Completed',
  expired: 'Expired',
  cancelled: 'Cancelled',
}
const EVENT: Record<string, string> = {
  book: 'Booked',
  walk_in: 'Walk-in started',
  accept: 'Driver accepted',
  arrive: 'Driver arrived',
  board: 'Passenger on board',
  drop_off: 'Dropped off',
  confirm_paid: 'Payment confirmed',
  cancel: 'Cancelled',
  expire: 'Expired',
}
const WHO: Record<BookingEventOut['actorKind'], string> = { passenger: 'passenger', driver: 'driver', admin: 'an admin', system: 'the system' }

const tone = (s: string) => (s === 'completed' ? 'good' : s === 'cancelled' || s === 'expired' ? 'bad' : 'warn')

function RideDialog({ ride, onClose }: { ride: BookingOut; onClose: () => void }) {
  const api = useApi()
  const ev = useQuery({ queryKey: ['events', ride.id], queryFn: async () => (await api.bookingEvents(ride.id)).items })
  const [reason, setReason] = useState('')
  const [err, setErr] = useState<string | undefined>()
  const cancel = useAction((r: string) => api.cancelBooking(ride.id, r), [['rides'], ['events', ride.id]], onClose)
  const active = ACTIVE.has(ride.status)

  return (
    <Dialog title={`${ride.pickup.label} → ${ride.dropoff.label}`} onClose={onClose} footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-body">
        <dt className="text-muted">Status</dt>
        <dd>
          <Badge tone={tone(ride.status)}>{STATUS[ride.status] ?? ride.status}</Badge>
        </dd>
        <dt className="text-muted">Passenger</dt>
        <dd>{ride.passenger ? `${ride.passenger.name} · ${ride.passenger.phone}` : '—'}</dd>
        <dt className="text-muted">Driver</dt>
        <dd>{ride.driver ? `${ride.driver.name} · ${ride.driver.plate}` : '—'}</dd>
        <dt className="text-muted">Fare</dt>
        <dd>
          {ride.fare ? peso(ride.fare.total) : '—'} · {ride.payment.method === 'gcash' ? 'GCash' : 'Cash'}
        </dd>
        {ride.cancelReason ? (
          <>
            <dt className="text-muted">Why cancelled</dt>
            <dd>{ride.cancelReason}</dd>
          </>
        ) : null}
      </dl>
      <h3 className="font-display text-body font-bold text-ink">What happened</h3>
      {ev.isPending ? (
        <Spinner label="Loading…" />
      ) : ev.isError ? (
        <ErrorBox error={ev.error} onRetry={() => void ev.refetch()} />
      ) : (
        <ol className="flex flex-col gap-2 border-l-2 border-line pl-4">
          {ev.data.map((e, i) => (
            <li key={i} className="text-body">
              <span className="font-semibold">{EVENT[e.event] ?? e.event}</span> <span className="text-muted">by {WHO[e.actorKind]}</span>
              <span className="block text-caption text-muted">{when(e.at)}</span>
              {e.reason ? <span className="block text-caption text-ink">“{e.reason}”</span> : null}
            </li>
          ))}
        </ol>
      )}
      {active ? (
        <div className="flex flex-col gap-2 rounded-xl border border-error/30 p-3">
          <Field label="Reason for cancelling" error={err}>
            {(p) => <textarea {...p} rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />}
          </Field>
          <Button
            variant="danger"
            loading={cancel.isPending}
            onClick={() => {
              if (!reason.trim()) return setErr('A reason is required')
              setErr(undefined)
              cancel.mutate(reason.trim())
            }}
          >
            Cancel ride
          </Button>
          <ActionError error={cancel.error} />
        </div>
      ) : null}
    </Dialog>
  )
}

export function Rides() {
  const api = useApi()
  const [status, setStatus] = useState('')
  const q = useQuery({ queryKey: ['rides', status], queryFn: async () => (await api.bookings(status ? { status } : {})).items })
  const [open, setOpen] = useState<BookingOut | null>(null)

  return (
    <>
      <PageHeader title="Rides" sub="The latest 100." />
      <div className="mb-4 w-60">
        <Field label="Status">
          {(p) => (
            <select {...p} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Any</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS[s]}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <QueryView q={q} isEmpty={(d) => d.length === 0} empty="No rides.">
        {(items) => (
          <Table caption="Rides" head={['Requested', 'Trip', 'Driver', 'Status', 'Fare', '']}>
            {items.map((r) => (
              <tr key={r.id}>
                <td className={`${td} whitespace-nowrap`}>{when(r.requestedAt)}</td>
                <td className={td}>
                  {r.pickup.label} → {r.dropoff.label}
                </td>
                <td className={td}>{r.driver?.name ?? '—'}</td>
                <td className={td}>
                  <Badge tone={tone(r.status)}>{STATUS[r.status] ?? r.status}</Badge>
                </td>
                <td className={td}>{r.fare ? peso(r.fare.total) : '—'}</td>
                <td className={`${td} text-right`}>
                  <Button size="sm" variant="ghost" aria-label={`Open ride ${r.id}`} onClick={() => setOpen(r)}>
                    Open
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </QueryView>
      {open ? <RideDialog ride={open} onClose={() => setOpen(null)} /> : null}
    </>
  )
}
