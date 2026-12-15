// Driver verifications and discount IDs (spec §15): oldest first, documents behind signed links, approve or reject.
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { useApi } from '../app/context.tsx'
import { DecideDialog, useAction } from '../components/actions.tsx'
import { Button, Dialog, PageHeader, QueryView, Segmented, Spinner, ErrorBox, Table, td } from '../components/ui.tsx'
import { day, when } from '../lib/format.ts'

type Tab = 'drivers' | 'discounts'
const PURPOSE: Record<string, string> = { id_photo: 'ID photo', selfie: 'Selfie', discount_id: 'Discount ID', gcash_qr: 'GCash QR' }
const KIND: Record<string, string> = { student: 'Student', senior: 'Senior citizen', pwd: 'PWD' }

function Documents({ accountId, name, onClose }: { accountId: string; name: string; onClose: () => void }) {
  const api = useApi()
  // Links expire in 10 minutes: never reuse an old answer.
  const q = useQuery({ queryKey: ['documents', accountId], queryFn: () => api.documents(accountId), staleTime: 0, gcTime: 0 })
  return (
    <Dialog title={`${name}: documents`} onClose={onClose} footer={<Button onClick={onClose}>Close</Button>}>
      {q.isPending ? (
        <Spinner label="Loading…" />
      ) : q.isError ? (
        <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.items.length ? (
        <ul className="flex flex-col gap-2">
          {q.data.items.map((d) => (
            <li key={d.purpose} className="flex items-center justify-between gap-3 rounded-lg border border-line p-3">
              <a href={d.url} target="_blank" rel="noreferrer" className="font-semibold text-primary underline">
                {PURPOSE[d.purpose] ?? d.purpose}
              </a>
              <span className="text-caption text-muted">uploaded {when(d.at)}</span>
            </li>
          ))}
          <li className="text-caption text-muted">Links work for 10 minutes. Reopen this to get fresh ones.</li>
        </ul>
      ) : (
        <p className="text-body text-muted">No documents uploaded yet.</p>
      )}
    </Dialog>
  )
}

interface Row {
  accountId: string
  name: string
  phone: string
  detail: string
  sub?: string
}

export function Verifications() {
  const api = useApi()
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'discounts' ? 'discounts' : 'drivers'
  const q = useQuery<Row[]>({
    queryKey: ['reviews', tab],
    queryFn: async () =>
      tab === 'drivers'
        ? (await api.driverReviews()).items.map((r) => ({ accountId: r.accountId, name: r.name, phone: r.phone, detail: `${r.plate} · licence ${r.licenseNo}` }))
        : (await api.discountReviews()).items.map((r) => ({
            accountId: r.accountId,
            name: r.name,
            phone: r.phone,
            detail: KIND[r.discount.kind ?? ''] ?? 'Discount',
            ...(r.discount.validUntil ? { sub: `valid until ${day(r.discount.validUntil)}` } : {}),
          })),
  })
  const [docs, setDocs] = useState<Row | null>(null)
  const [deciding, setDeciding] = useState<{ row: Row; decision: 'approved' | 'rejected' } | null>(null)
  const decide = useAction(
    (a: { id: string; decision: 'approved' | 'rejected'; note?: string }) =>
      (tab === 'drivers' ? api.decideDriver : api.decideDiscount)(a.id, { decision: a.decision, ...(a.note ? { note: a.note } : {}) }),
    [['reviews']],
    () => setDeciding(null),
  )

  return (
    <>
      <PageHeader title="Verifications" sub="Oldest first." />
      <div className="mb-4 inline-block" data-tour="discount-tab">
        <Segmented
          label="Queue"
          value={tab}
          onChange={(v) => setParams({ tab: v })}
          options={[
            { value: 'drivers', label: 'Drivers' },
            { value: 'discounts', label: 'Discount IDs' },
          ]}
        />
      </div>
      <div data-tour="review-list">
      <QueryView q={q} isEmpty={(d) => d.length === 0} empty={tab === 'drivers' ? 'No drivers waiting for review.' : 'No discount IDs waiting for review.'}>
        {(rows) => (
          <Table caption={tab === 'drivers' ? 'Drivers waiting for review' : 'Discount IDs waiting for review'} head={['Name', 'Phone', 'Details', '']}>
            {rows.map((r) => (
              <tr key={r.accountId}>
                <td className={`${td} font-semibold`}>{r.name}</td>
                <td className={td}>{r.phone}</td>
                <td className={td}>
                  <span>{r.detail}</span>
                  {r.sub ? <span className="block text-caption text-muted">{r.sub}</span> : null}
                </td>
                <td className={`${td} whitespace-nowrap text-right`}>
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="ghost" aria-label={`Documents for ${r.name}`} onClick={() => setDocs(r)}>
                      Documents
                    </Button>
                    <Button size="sm" variant="secondary" aria-label={`Reject ${r.name}`} onClick={() => (decide.reset(), setDeciding({ row: r, decision: 'rejected' }))}>
                      Reject
                    </Button>
                    <Button size="sm" aria-label={`Approve ${r.name}`} onClick={() => (decide.reset(), setDeciding({ row: r, decision: 'approved' }))}>
                      Approve
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </QueryView>
      </div>
      {docs ? <Documents accountId={docs.accountId} name={docs.name} onClose={() => setDocs(null)} /> : null}
      {deciding ? (
        <DecideDialog
          name={deciding.row.name}
          decision={deciding.decision}
          busy={decide.isPending}
          error={decide.error}
          onClose={() => setDeciding(null)}
          onConfirm={(note) => decide.mutate({ id: deciding.row.accountId, decision: deciding.decision, ...(note ? { note } : {}) })}
        />
      ) : null}
    </>
  )
}
