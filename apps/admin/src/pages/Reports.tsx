// Ride reports (spec §15): filter by status; move a report along with a note.
import type { ReportOut } from '@todago/contracts'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useApi } from '../app/context.tsx'
import { ActionError, useAction } from '../components/actions.tsx'
import { Badge, Button, Dialog, Field, PageHeader, QueryView, Segmented, Table, td } from '../components/ui.tsx'
import { when } from '../lib/format.ts'

type Status = ReportOut['status']
type Next = Exclude<Status, 'open'>
const KIND: Record<string, string> = {
  rude: 'Rude',
  unsafe_driving: 'Unsafe driving',
  overcharging: 'Overcharging',
  harassment: 'Harassment',
  no_show: 'No-show',
  lost_item: 'Lost item',
  other: 'Other',
}
const STATUS: Record<Status, string> = { open: 'Open', in_progress: 'In progress', resolved: 'Resolved', dismissed: 'Dismissed' }

function UpdateDialog({ r, onClose }: { r: ReportOut; onClose: () => void }) {
  const api = useApi()
  const [next, setNext] = useState<Next>(r.status === 'open' ? 'in_progress' : 'resolved')
  const [note, setNote] = useState('')
  const run = useAction(() => api.patchReport(r.id, { status: next, ...(note.trim() ? { note: note.trim() } : {}) }), [['reports']], onClose)
  return (
    <Dialog
      title={`${KIND[r.kind] ?? r.kind} report`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={run.isPending} onClick={() => run.mutate(undefined)}>
            Save
          </Button>
        </>
      }
    >
      <Field label="New status">
        {(p) => (
          <select {...p} value={next} onChange={(e) => setNext(e.target.value as Next)}>
            <option value="in_progress">In progress</option>
            <option value="resolved">Resolved</option>
            <option value="dismissed">Dismissed</option>
          </select>
        )}
      </Field>
      <Field label="Note (optional)">{(p) => <textarea {...p} rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      <ActionError error={run.error} />
    </Dialog>
  )
}

export function Reports() {
  const api = useApi()
  const [status, setStatus] = useState<Status>('open')
  const q = useQuery({ queryKey: ['reports', status], queryFn: async () => (await api.reports({ status })).items })
  const [editing, setEditing] = useState<ReportOut | null>(null)
  const closed = status === 'resolved' || status === 'dismissed'

  return (
    <>
      <PageHeader title="Reports" sub="Problems people reported about a ride." />
      <div className="mb-4">
        <Segmented label="Status" value={status} onChange={setStatus} options={(Object.keys(STATUS) as Status[]).map((s) => ({ value: s, label: STATUS[s] }))} />
      </div>
      <QueryView q={q} isEmpty={(d) => d.length === 0} empty={`No ${STATUS[status].toLowerCase()} reports.`}>
        {(items) => (
          <Table caption={`${STATUS[status]} reports`} head={['Kind', 'What they said', 'From', 'Sent', '']}>
            {items.map((r) => (
              <tr key={r.id}>
                <td className={td}>
                  <Badge tone={r.kind === 'harassment' || r.kind === 'unsafe_driving' ? 'bad' : 'neutral'}>{KIND[r.kind] ?? r.kind}</Badge>
                </td>
                <td className={td}>
                  <span>{r.text ?? '—'}</span>
                  {r.note ? <span className="mt-1 block text-caption text-muted">Staff note: {r.note}</span> : null}
                </td>
                <td className={td}>{r.reporter === 'driver' ? 'Driver' : 'Passenger'}</td>
                <td className={`${td} whitespace-nowrap`}>{when(r.at)}</td>
                <td className={`${td} text-right`}>
                  {closed ? null : (
                    <Button size="sm" variant="secondary" aria-label={`Update report ${r.id}`} onClick={() => setEditing(r)}>
                      Update
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </QueryView>
      {editing ? <UpdateDialog r={editing} onClose={() => setEditing(null)} /> : null}
    </>
  )
}
