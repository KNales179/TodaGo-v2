// Accounts (spec §15): search with role and status filters, then suspend, ban or reactivate with a reason.
import type { AccountRowOut } from '@todago/contracts'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useApi, useAuth } from '../app/context.tsx'
import { ActionError, useAction } from '../components/actions.tsx'
import { Badge, Button, Dialog, ErrorBox, Field, PageHeader, Spinner, Empty, Table, td } from '../components/ui.tsx'
import { checkStatusForm, statusActions, untilFromDate, type StatusAction } from '../features/accounts/status.logic.ts'
import type { StatusIn } from '../lib/api/client.ts'
import { day } from '../lib/format.ts'

const ROLE_LABEL: Record<string, string> = { passenger: 'Passenger', driver: 'Driver', president: 'President', admin: 'Admin', superAdmin: 'Super admin' }
const VERB: Record<StatusAction, string> = { suspend: 'Suspend', ban: 'Ban', reactivate: 'Reactivate' }

function StatusBadge({ row }: { row: AccountRowOut }) {
  if (row.status === 'banned') return <Badge tone="bad">Banned</Badge>
  if (row.status === 'suspended') return <Badge tone="warn">Suspended{row.suspendedUntil ? ` to ${day(row.suspendedUntil)}` : ''}</Badge>
  return <Badge tone="good">Active</Badge>
}

function StatusDialog({ row, action, onClose }: { row: AccountRowOut; action: StatusAction; onClose: () => void }) {
  const api = useApi()
  const [reason, setReason] = useState('')
  const [until, setUntil] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const run = useAction((b: StatusIn) => api.setStatus(row.id, b), [['accounts']], onClose)
  const name = row.name ?? row.email

  const submit = () => {
    const e = checkStatusForm({ action, reason, until }, new Date())
    setErrors(e)
    if (Object.keys(e).length) return
    const r = reason.trim()
    run.mutate(action === 'suspend' ? { status: 'suspended', reason: r, until: untilFromDate(until) } : action === 'ban' ? { status: 'banned', reason: r } : { status: 'active', reason: r })
  }

  return (
    <Dialog
      title={`${VERB[action]} ${name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={action === 'reactivate' ? 'primary' : 'danger'} loading={run.isPending} onClick={submit}>
            {VERB[action]}
          </Button>
        </>
      }
    >
      {action !== 'reactivate' ? <p className="text-body text-muted">They are signed out everywhere at once and see the reason, with a way to appeal.</p> : null}
      <Field label="Reason" error={errors.reason}>
        {(p) => <textarea {...p} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
      </Field>
      {action === 'suspend' ? (
        <Field label="Last day" error={errors.until} hint="The suspension ends at midnight after this day (Lucena time).">
          {(p) => <input {...p} type="date" value={until} onChange={(e) => setUntil(e.target.value)} />}
        </Field>
      ) : null}
      <ActionError error={run.error} />
    </Dialog>
  )
}

interface Filters {
  q: string
  role: string
  status: string
}

export function Accounts() {
  const api = useApi()
  const { me } = useAuth()
  const [draft, setDraft] = useState<Filters>({ q: '', role: '', status: '' })
  const [filters, setFilters] = useState<Filters>(draft)
  const [acting, setActing] = useState<{ row: AccountRowOut; action: StatusAction } | null>(null)
  const q = useInfiniteQuery({
    queryKey: ['accounts', filters],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api.accounts({ q: filters.q.trim() || undefined, role: filters.role || undefined, status: filters.status || undefined, before: pageParam }),
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  })
  const rows = q.data?.pages.flatMap((p) => p.items) ?? []
  const meRef = { id: me?.account.id ?? '', roles: me?.account.roles ?? [] }

  const search = (e: FormEvent) => {
    e.preventDefault()
    setFilters(draft)
  }

  return (
    <>
      <PageHeader title="Accounts" sub="Search by email, name or phone." />
      <form onSubmit={search} className="mb-4 grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-[1fr_160px_160px_auto] sm:items-end">
        <Field label="Search">{(p) => <input {...p} type="search" maxLength={80} value={draft.q} onChange={(e) => setDraft({ ...draft, q: e.target.value })} />}</Field>
        <Field label="Role">
          {(p) => (
            <select {...p} value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value })}>
              <option value="">Any</option>
              {Object.entries(ROLE_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Status">
          {(p) => (
            <select {...p} value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })}>
              <option value="">Any</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
              <option value="banned">Banned</option>
            </select>
          )}
        </Field>
        <Button type="submit">Search</Button>
      </form>

      {q.isPending ? (
        <Spinner label="Loading…" />
      ) : q.isError ? (
        <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
      ) : rows.length === 0 ? (
        <Empty>No accounts match.</Empty>
      ) : (
        <>
          <Table caption="Accounts" head={['Name', 'Email', 'Role', 'Status', '']}>
            {rows.map((r) => {
              const actions = statusActions(r, meRef)
              const name = r.name ?? r.email
              return (
                <tr key={r.id}>
                  <td className={td}>
                    <span className="font-semibold">{r.name ?? '—'}</span>
                    {r.phone ? <span className="block text-caption text-muted">{r.phone}</span> : null}
                  </td>
                  <td className={td}>{r.email}</td>
                  <td className={td}>{r.roles.map((x) => ROLE_LABEL[x] ?? x).join(', ')}</td>
                  <td className={td}>
                    <StatusBadge row={r} />
                    {r.statusReason ? <span className="mt-1 block text-caption text-muted">{r.statusReason}</span> : null}
                  </td>
                  <td className={`${td} whitespace-nowrap text-right`}>
                    <div className="flex justify-end gap-2">
                      {actions.map((a) => (
                        <Button key={a} size="sm" variant={a === 'reactivate' ? 'secondary' : a === 'ban' ? 'danger' : 'secondary'} aria-label={`${VERB[a]} ${name}`} onClick={() => setActing({ row: r, action: a })}>
                          {VERB[a]}
                        </Button>
                      ))}
                    </div>
                  </td>
                </tr>
              )
            })}
          </Table>
          {q.hasNextPage ? (
            <div className="mt-4 flex justify-center">
              <Button variant="secondary" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
                Load more
              </Button>
            </div>
          ) : null}
        </>
      )}
      {acting ? <StatusDialog row={acting.row} action={acting.action} onClose={() => setActing(null)} /> : null}
    </>
  )
}
