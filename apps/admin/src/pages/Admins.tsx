// Admins (spec §15, super admins only): the list, add an admin, remove one (never yourself).
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useApi, useAuth } from '../app/context.tsx'
import { ActionError, useAction } from '../components/actions.tsx'
import { Badge, Button, Dialog, Field, PageHeader, QueryView, Table, td } from '../components/ui.tsx'
import { day } from '../lib/format.ts'

function AddAdmin({ onClose }: { onClose: () => void }) {
  const api = useApi()
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const add = useAction((b: { email: string; name: string; password: string }) => api.createAdmin(b), [['admins']], onClose)

  const submit = () => {
    const e: Record<string, string> = {}
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) e.email = 'Enter an email address'
    if (!name.trim()) e.name = 'A name is required'
    if (password.length < 8) e.password = 'At least 8 characters'
    setErrors(e)
    if (!Object.keys(e).length) add.mutate({ email: email.trim(), name: name.trim(), password })
  }

  return (
    <Dialog
      title="Add admin"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={add.isPending} onClick={submit}>
            Add
          </Button>
        </>
      }
    >
      <p className="text-body text-muted">Give them the temporary password in person. They set up two-step sign-in the first time they sign in.</p>
      <Field label="Email" error={errors.email}>
        {(p) => <input {...p} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
      </Field>
      <Field label="Name" error={errors.name}>
        {(p) => <input {...p} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <Field label="Temporary password" error={errors.password}>
        {(p) => <input {...p} type="text" autoComplete="new-password" maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} />}
      </Field>
      <ActionError error={add.error} />
    </Dialog>
  )
}

export function Admins() {
  const api = useApi()
  const { me } = useAuth()
  const q = useQuery({ queryKey: ['admins'], queryFn: async () => (await api.admins()).items })
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null)
  const remove = useAction((id: string) => api.removeAdmin(id), [['admins'], ['accounts']], () => setRemoving(null))

  return (
    <>
      <PageHeader title="Admins" sub="Only super admins see this page." actions={<Button onClick={() => setAdding(true)}>Add admin</Button>} />
      <QueryView q={q}>
        {(items) => (
          <Table caption="Admins" head={['Name', 'Email', 'Role', 'Status', 'Added', '']}>
            {items.map((a) => (
              <tr key={a.id}>
                <td className={`${td} font-semibold`}>{a.name ?? '—'}</td>
                <td className={td}>{a.email}</td>
                <td className={td}>{a.roles.includes('superAdmin') ? 'Super admin' : 'Admin'}</td>
                <td className={td}>{a.status === 'active' ? <Badge tone="good">Active</Badge> : <Badge tone="bad">{a.status === 'banned' ? 'Removed' : 'Suspended'}</Badge>}</td>
                <td className={td}>{day(a.createdAt)}</td>
                <td className={`${td} text-right`}>
                  {a.id !== me?.account.id && a.status === 'active' ? (
                    <Button size="sm" variant="ghost" aria-label={`Remove ${a.name ?? a.email}`} onClick={() => (remove.reset(), setRemoving({ id: a.id, name: a.name ?? a.email }))}>
                      Remove
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </QueryView>
      {adding ? <AddAdmin onClose={() => setAdding(false)} /> : null}
      {removing ? (
        <Dialog
          title={`Remove ${removing.name}?`}
          onClose={() => setRemoving(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setRemoving(null)}>
                Cancel
              </Button>
              <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate(removing.id)}>
                Remove
              </Button>
            </>
          }
        >
          <p className="text-body">They are signed out everywhere and can't sign in again. Their past actions stay in the audit log.</p>
          <ActionError error={remove.error} />
        </Dialog>
      ) : null}
    </>
  )
}
