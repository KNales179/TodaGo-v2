// Shared pieces for pages that change things: a mutation that refreshes the right lists, and the
// approve/reject dialog used by verifications and appeals.
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { useState } from 'react'
import { failureText } from '../lib/errors.ts'
import { Button, Dialog, Field } from './ui.tsx'

/** Runs `fn`, then refreshes every query under `keys` and the dashboard counts. */
export function useAction<A, R>(fn: (a: A) => Promise<R>, keys: QueryKey[], onDone?: (r: R) => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async (r) => {
      await Promise.all([...keys, ['stats']].map((k) => qc.invalidateQueries({ queryKey: k })))
      onDone?.(r)
    },
  })
}

export function ActionError({ error }: { error: unknown }) {
  if (!error) return null
  return (
    <p role="alert" className="text-caption text-error">
      {failureText(error)}
    </p>
  )
}

/** "Approve X?" / "Reject X?" with an optional note. */
export function DecideDialog({
  name,
  decision,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  name: string
  decision: 'approved' | 'rejected'
  busy: boolean
  error: unknown
  onConfirm: (note: string | undefined) => void
  onClose: () => void
}) {
  const [note, setNote] = useState('')
  const verb = decision === 'approved' ? 'Approve' : 'Reject'
  return (
    <Dialog
      title={`${verb} ${name}?`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={decision === 'approved' ? 'primary' : 'danger'} loading={busy} onClick={() => onConfirm(note.trim() || undefined)}>
            {verb}
          </Button>
        </>
      }
    >
      <Field label="Note (optional)" hint="The person sees this in their notification.">
        {(p) => <textarea {...p} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}
      </Field>
      <ActionError error={error} />
    </Dialog>
  )
}
