// Fares (spec §15): every version newest first with who made it and what changed, and a new version form
// prefilled from the current one, checked with the API's schema before posting.
import type { FareVersionOut } from '@todago/contracts'
import type { FareConfig } from '@todago/core'
import { DISCOUNT_KINDS } from '@todago/contracts'
import { useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useApi } from '../app/context.tsx'
import { ActionError, useAction } from '../components/actions.tsx'
import { Badge, Button, Card, Field, focusRing, PageHeader, QueryView } from '../components/ui.tsx'
import { configToForm, fareDiff, fareErrors, FIELD_LABEL, formToConfig, pathLabel, type FareForm, type RuleForm } from '../features/fares/fares.logic.ts'
import { peso, when } from '../lib/format.ts'

const KIND: Record<string, string> = { senior: 'Senior citizens', pwd: 'PWD', student: 'Students' }
const NUMBER_FIELDS = ['baseKm', 'baseFare', 'addlPerKm', 'shortKm', 'shortFare'] as const

function RuleFields({ group, title, form, setForm, errors }: { group: 'regular' | 'special'; title: string; form: FareForm; setForm: (f: FareForm) => void; errors: Record<string, string> }) {
  const set = (patch: Partial<RuleForm>) => setForm({ ...form, [group]: { ...form[group], ...patch } })
  return (
    <fieldset className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <legend className="px-1 font-display text-body font-bold text-ink">{title}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {NUMBER_FIELDS.map((k) => (
          <Field key={k} label={`${title} ${FIELD_LABEL[k]}`} error={errors[`${group}.${k}`]} hint={k.startsWith('short') ? 'Optional' : undefined}>
            {(p) => <input {...p} inputMode="decimal" value={form[group][k]} onChange={(e) => set({ [k]: e.target.value })} />}
          </Field>
        ))}
        <Field label={`${title} charged`}>
          {(p) => (
            <select {...p} value={form[group].chargeMode} onChange={(e) => set({ chargeMode: e.target.value as RuleForm['chargeMode'] })}>
              <option value="per_passenger">Per passenger</option>
              <option value="per_trip">Per trip</option>
            </select>
          )}
        </Field>
      </div>
    </fieldset>
  )
}

function NewVersion({ current, onDone }: { current: FareVersionOut; onDone: () => void }) {
  const api = useApi()
  const [form, setForm] = useState<FareForm>(configToForm(current.config))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const post = useAction((c: FareConfig) => api.postFares(c), [['fares']], onDone)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const config = formToConfig(form)
    const errs = fareErrors(config)
    setErrors(errs)
    if (!Object.keys(errs).length) post.mutate(config)
  }

  const d = form.discounts
  return (
    <Card title="New fare version">
      <form aria-label="New fare version" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <p className="text-caption text-muted">It applies to quotes made after you publish. Rides already booked keep their fare.</p>
        <RuleFields group="regular" title="Regular" form={form} setForm={setForm} errors={errors} />
        <RuleFields group="special" title="Special" form={form} setForm={setForm} errors={errors} />
        <fieldset className="flex flex-col gap-3 rounded-xl border border-line p-4">
          <legend className="px-1 font-display text-body font-bold text-ink">Discounts</legend>
          <label className="flex items-center gap-2 text-body">
            <input type="checkbox" checked={d.enabled} onChange={(e) => setForm({ ...form, discounts: { ...d, enabled: e.target.checked } })} className={focusRing} />
            Discounts on
          </label>
          <Field label="Discount percent" error={errors['discounts.percent']}>
            {(p) => <input {...p} inputMode="numeric" value={d.percent} onChange={(e) => setForm({ ...form, discounts: { ...d, percent: e.target.value } })} />}
          </Field>
          <div role="group" aria-label="Applies to" className="flex flex-wrap gap-4">
            {DISCOUNT_KINDS.map((k) => (
              <label key={k} className="flex items-center gap-2 text-body">
                <input
                  type="checkbox"
                  checked={d.appliesTo.includes(k)}
                  onChange={(e) => setForm({ ...form, discounts: { ...d, appliesTo: e.target.checked ? [...d.appliesTo, k] : d.appliesTo.filter((x) => x !== k) } })}
                  className={focusRing}
                />
                {KIND[k]}
              </label>
            ))}
          </div>
        </fieldset>
        {Object.keys(errors).length ? <p className="text-caption text-error">Fix the fields marked above.</p> : null}
        <ActionError error={post.error} />
        <div className="flex gap-2">
          <Button type="submit" loading={post.isPending}>
            Publish version
          </Button>
          <Button variant="secondary" onClick={onDone}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  )
}

function Summary({ v }: { v: FareVersionOut }) {
  const r = v.config.regular
  const sp = v.config.special
  return (
    <p className="text-caption text-muted">
      Regular {peso(r.baseFare)} for {r.baseKm} km, +{peso(r.addlPerKm)}/km · Special {peso(sp.baseFare)} for {sp.baseKm} km, +{peso(sp.addlPerKm)}/km · Discount{' '}
      {v.config.discounts.enabled ? `${v.config.discounts.percent}%` : 'off'}
    </p>
  )
}

export function Fares() {
  const api = useApi()
  const q = useQuery({ queryKey: ['fares'], queryFn: async () => [...(await api.fares()).items].sort((a, b) => b.version - a.version) })
  const [editing, setEditing] = useState(false)
  return (
    <>
      <PageHeader
        tour="fares"
        title="Fares"
        sub="Every version is kept. The newest one is in use."
        actions={
          q.data?.length && !editing ? (
            <Button onClick={() => setEditing(true)} aria-label="New version">
              New version
            </Button>
          ) : null
        }
      />
      <QueryView q={q} isEmpty={(d) => d.length === 0} empty="No fare versions yet.">
        {(items) => (
          <div className="flex flex-col gap-6">
            {editing ? <NewVersion current={items[0]!} onDone={() => setEditing(false)} /> : null}
            <ol aria-label="Fare versions" className="flex flex-col gap-3">
              {items.map((v, i) => {
                const changed = items[i + 1] ? fareDiff(items[i + 1]!.config, v.config) : []
                return (
                  <li key={v.version} className="rounded-xl border border-line bg-surface p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-body font-bold text-ink">Version {v.version}</span>
                      {i === 0 ? <Badge tone="good">In use</Badge> : null}
                      <span className="text-caption text-muted">
                        from {when(v.effectiveFrom)} · {v.createdBy ? 'by an admin' : 'built in'}
                      </span>
                    </div>
                    <Summary v={v} />
                    {changed.length ? <p className="mt-1 text-caption text-ink">Changed: {changed.map(pathLabel).join(', ')}</p> : null}
                  </li>
                )
              })}
            </ol>
          </div>
        )}
      </QueryView>
    </>
  )
}
