// Appeals against bans and suspensions (spec §15): pending first; approve (restores the account) or reject.
import type { AppealOut } from '@todago/contracts'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useApi } from '../app/context.tsx'
import { DecideDialog, useAction } from '../components/actions.tsx'
import { Badge, Button, Card, PageHeader, QueryView, Segmented } from '../components/ui.tsx'
import { when } from '../lib/format.ts'

type Status = AppealOut['status']

export function Appeals() {
  const api = useApi()
  const [status, setStatus] = useState<Status>('pending')
  const q = useQuery({ queryKey: ['appeals', status], queryFn: async () => (await api.appeals({ status })).items })
  const [deciding, setDeciding] = useState<{ a: AppealOut; decision: 'approved' | 'rejected' } | null>(null)
  const decide = useAction((x: { id: string; decision: 'approved' | 'rejected'; note?: string }) => api.decideAppeal(x.id, { decision: x.decision, ...(x.note ? { note: x.note } : {}) }), [['appeals'], ['accounts']], () =>
    setDeciding(null),
  )

  return (
    <>
      <PageHeader title="Appeals" sub="People asking to lift a ban or suspension." />
      <div className="mb-4">
        <Segmented
          label="Status"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'pending', label: 'Pending' },
            { value: 'approved', label: 'Approved' },
            { value: 'rejected', label: 'Rejected' },
          ]}
        />
      </div>
      <QueryView q={q} isEmpty={(d) => d.length === 0} empty={`No ${status} appeals.`}>
        {(items) => (
          <ul className="flex flex-col gap-3">
            {items.map((a) => (
              <li key={a.id}>
                <Card>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={a.type === 'ban' ? 'bad' : 'warn'}>{a.type === 'ban' ? 'Banned' : 'Suspended'}</Badge>
                      <Badge tone="info">{a.role === 'driver' ? 'Driver' : 'Passenger'}</Badge>
                      <span className="text-caption text-muted">sent {when(a.at)}</span>
                    </div>
                    {a.status === 'pending' ? (
                      <div className="flex gap-2">
                        <Button size="sm" variant="secondary" aria-label={`Reject appeal ${a.id}`} onClick={() => (decide.reset(), setDeciding({ a, decision: 'rejected' }))}>
                          Reject
                        </Button>
                        <Button size="sm" aria-label={`Approve appeal ${a.id}`} onClick={() => (decide.reset(), setDeciding({ a, decision: 'approved' }))}>
                          Approve
                        </Button>
                      </div>
                    ) : (
                      <span className="text-caption text-muted">decided {a.decidedAt ? when(a.decidedAt) : ''}</span>
                    )}
                  </div>
                  <p className="mt-3 text-caption text-muted">Restricted for: {a.restrictionReason ?? 'no reason given'}</p>
                  <blockquote className="mt-2 border-l-4 border-primary/40 pl-3 text-body text-ink">{a.text}</blockquote>
                  {a.note ? <p className="mt-2 text-caption text-muted">Staff note: {a.note}</p> : null}
                </Card>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
      {deciding ? (
        <DecideDialog
          name="this appeal"
          decision={deciding.decision}
          busy={decide.isPending}
          error={decide.error}
          onClose={() => setDeciding(null)}
          onConfirm={(note) => decide.mutate({ id: deciding.a.id, decision: deciding.decision, ...(note ? { note } : {}) })}
        />
      ) : null}
    </>
  )
}
