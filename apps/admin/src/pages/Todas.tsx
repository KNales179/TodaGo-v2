// TODAs and their lines (spec §15): the list, a map, the TODA form (terminal picked on the map), the line editor
// (click to draw, undo, clear, named stops, main line), president appointment and invites.
import { brand } from '@todago/config'
import type { LineOut, TodaOut } from '@todago/contracts'
import { useQuery } from '@tanstack/react-query'
import type { FeatureCollection } from 'geojson'
import { useMemo, useState, type FormEvent } from 'react'
import { useApi } from '../app/context.tsx'
import { ActionError, useAction } from '../components/actions.tsx'
import { Badge, Button, Card, Dialog, Empty, Field, focusRing, PageHeader, QueryView, Segmented } from '../components/ui.tsx'
import { MapCanvas, type Overlay } from '../features/map/MapCanvas.tsx'
import { LUCENA_CENTRE } from '../features/map/map.logic.ts'
import { addPoint, addStop, clearPath, draftErrors, emptyDraft, removeStop, undoPoint, type LineDraft } from '../features/todas/line-draft.logic.ts'
import type { TodaIn } from '../lib/api/client.ts'

type LngLat = [number, number]
type Editing = { kind: 'none' } | { kind: 'toda'; id: string | null } | { kind: 'line'; lineId: string | null }
const c = brand.colors.light

const fmt = (p: LngLat | null) => (p ? `${p[1].toFixed(5)}, ${p[0].toFixed(5)}` : 'not set')

function TodaForm({ toda, terminal, onSaved, onCancel }: { toda: TodaOut | null; terminal: LngLat | null; onSaved: (t: TodaOut) => void; onCancel: () => void }) {
  const api = useApi()
  const [name, setName] = useState(toda?.name ?? '')
  const [barangay, setBarangay] = useState(toda?.barangay ?? '')
  const [zone, setZone] = useState(String(toda?.zoneRadiusM ?? 0))
  const [active, setActive] = useState(toda?.active ?? true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useAction((b: TodaIn) => (toda ? api.patchToda(toda.id, b) : api.createToda(b)), [['todas'], ['toda']], (r) => onSaved(r.toda))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const z = Number(zone)
    const errs: Record<string, string> = {}
    if (!name.trim()) errs.name = 'A name is required'
    if (!terminal) errs.terminal = 'Click the map where the terminal is'
    if (!Number.isInteger(z) || z < 0 || z > 5000) errs.zone = 'A whole number of metres, 0 to 5000'
    setErrors(errs)
    if (Object.keys(errs).length) return
    save.mutate({ name: name.trim(), barangay: barangay.trim(), terminal: terminal!, zoneRadiusM: z, active })
  }

  return (
    <form aria-label="TODA details" onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <Field label="Name" error={errors.name}>
        {(p) => <input {...p} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <Field label="Barangay">{(p) => <input {...p} maxLength={80} value={barangay} onChange={(e) => setBarangay(e.target.value)} />}</Field>
      <Field label="Driver zone radius (m)" hint="0 uses the default, 100 m around the terminal." error={errors.zone}>
        {(p) => <input {...p} type="number" min={0} max={5000} value={zone} onChange={(e) => setZone(e.target.value)} />}
      </Field>
      <div className="text-caption">
        <span className="font-semibold text-ink">Terminal: </span>
        <span className="text-muted">{fmt(terminal)}</span>
        <p className={errors.terminal ? 'text-error' : 'text-muted'}>{errors.terminal ?? 'Click the map to move it.'}</p>
      </div>
      <label className="flex items-center gap-2 text-body">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className={focusRing} />
        Active (shown in the app)
      </label>
      <ActionError error={save.error} />
      <div className="flex gap-2">
        <Button type="submit" loading={save.isPending}>
          Save TODA
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

function LineForm({
  todaId,
  line,
  draft,
  setDraft,
  clickMode,
  setClickMode,
  onDone,
}: {
  todaId: string
  line: LineOut | null
  draft: LineDraft
  setDraft: (d: LineDraft) => void
  clickMode: 'path' | 'stop'
  setClickMode: (m: 'path' | 'stop') => void
  onDone: () => void
}) {
  const api = useApi()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useAction((d: LineDraft) => (line ? api.patchLine(line.id, d) : api.addLine(todaId, d)), [['toda', todaId], ['todas']], onDone)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const errs = draftErrors(draft)
    setErrors(errs)
    if (!Object.keys(errs).length) save.mutate({ ...draft, name: draft.name.trim() })
  }

  return (
    <form aria-label="Line" onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <Field label="Line name" error={errors.name}>
        {(p) => <input {...p} maxLength={80} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />}
      </Field>
      <label className="flex items-center gap-2 text-body">
        <input type="checkbox" checked={draft.isMain} onChange={(e) => setDraft({ ...draft, isMain: e.target.checked })} className={focusRing} />
        Main line
      </label>
      <div className="flex flex-col gap-2">
        <Segmented
          label="A map click adds"
          value={clickMode}
          onChange={setClickMode}
          options={[
            { value: 'path', label: 'Path point' },
            { value: 'stop', label: 'Stop' },
          ]}
        />
        <p className="text-caption text-muted">
          {draft.path.length} point{draft.path.length === 1 ? '' : 's'} on the path.
        </p>
        {errors.path ? <p className="text-caption text-error">{errors.path}</p> : null}
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" disabled={!draft.path.length} onClick={() => setDraft(undoPoint(draft))}>
            Undo point
          </Button>
          <Button size="sm" variant="secondary" disabled={!draft.path.length} onClick={() => setDraft(clearPath(draft))}>
            Clear path
          </Button>
        </div>
      </div>
      {draft.stops.length ? (
        <ul className="flex flex-col gap-2" aria-label="Stops">
          {draft.stops.map((s, i) => (
            <li key={i} className="flex items-center gap-2">
              <input
                aria-label={`Stop ${i + 1} name`}
                value={s.name}
                maxLength={80}
                onChange={(e) => setDraft({ ...draft, stops: draft.stops.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })}
                className={`flex-1 rounded-md border border-line bg-bg px-2 py-1 text-caption ${focusRing}`}
              />
              <Button size="sm" variant="ghost" aria-label={`Remove stop ${i + 1}`} onClick={() => setDraft(removeStop(draft, i))}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {Object.keys(errors).some((k) => k.startsWith('stops')) ? <p className="text-caption text-error">Every stop needs a name.</p> : null}
      <ActionError error={save.error} />
      <div className="flex gap-2">
        <Button type="submit" loading={save.isPending}>
          Save line
        </Button>
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

function President({ toda }: { toda: TodaOut }) {
  const api = useApi()
  const members = useQuery({ queryKey: ['members', toda.id], queryFn: () => api.accounts({ todaId: toda.id }) })
  const [pick, setPick] = useState('')
  const [invitee, setInvitee] = useState('')
  const appoint = useAction((id: string) => api.setPresident(toda.id, id), [['members', toda.id]])
  const invite = useAction((id: string) => api.invite(toda.id, id), [], () => setInvitee(''))
  const drivers = members.data?.items ?? []

  return (
    <Card title="President">
      {drivers.length === 0 && !members.isPending ? <p className="mb-3 text-caption text-muted">No member drivers yet. Invite one below.</p> : null}
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Field label="Member driver">
            {(p) => (
              <select {...p} value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">Choose…</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name ?? d.email}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <Button disabled={!pick} loading={appoint.isPending} onClick={() => appoint.mutate(pick)}>
          Appoint
        </Button>
      </div>
      {appoint.isSuccess ? <p className="mt-2 text-caption text-primary">President appointed.</p> : null}
      <ActionError error={appoint.error} />
      <form
        className="mt-4 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (/^[a-f0-9]{24}$/i.test(invitee.trim())) invite.mutate(invitee.trim())
        }}
      >
        <div className="flex-1">
          <Field label="Invite a driver (account id)" hint="Find the id on the Accounts page.">
            {(p) => <input {...p} value={invitee} onChange={(e) => setInvitee(e.target.value)} placeholder="24 characters" />}
          </Field>
        </div>
        <Button type="submit" variant="secondary" disabled={!/^[a-f0-9]{24}$/i.test(invitee.trim())} loading={invite.isPending}>
          Invite
        </Button>
      </form>
      {invite.isSuccess ? <p className="mt-2 text-caption text-primary">Invite sent.</p> : null}
      <ActionError error={invite.error} />
    </Card>
  )
}

function lineGeo(lines: { path: LngLat[]; id: string }[]): FeatureCollection {
  return { type: 'FeatureCollection', features: lines.filter((l) => l.path.length >= 2).map((l, i) => ({ type: 'Feature', id: i, geometry: { type: 'LineString', coordinates: l.path }, properties: { id: l.id } })) }
}
function pointGeo(points: { point: LngLat; name: string }[]): FeatureCollection {
  return { type: 'FeatureCollection', features: points.map((p, i) => ({ type: 'Feature', id: i, geometry: { type: 'Point', coordinates: p.point }, properties: { name: p.name } })) }
}

export function Todas() {
  const api = useApi()
  const list = useQuery({ queryKey: ['todas'], queryFn: async () => (await api.todas()).items })
  const [selected, setSelected] = useState<string | null>(null)
  const detail = useQuery({ queryKey: ['toda', selected], queryFn: async () => (await api.toda(selected!)).toda, enabled: !!selected })
  const [editing, setEditing] = useState<Editing>({ kind: 'none' })
  const [terminal, setTerminal] = useState<LngLat | null>(null)
  const [draft, setDraft] = useState<LineDraft>(emptyDraft())
  const [clickMode, setClickMode] = useState<'path' | 'stop'>('path')
  const [deleting, setDeleting] = useState<LineOut | null>(null)
  const del = useAction((id: string) => api.deleteLine(id), [['toda', selected], ['todas']], () => setDeleting(null))

  const toda = selected ? detail.data ?? null : null

  const overlays = useMemo<Overlay[]>(() => {
    const lines = editing.kind === 'line' ? (toda?.lines ?? []).filter((l) => l.id !== editing.lineId) : (toda?.lines ?? [])
    const out: Overlay[] = [{ id: 'lines', kind: 'line', data: lineGeo(lines), paint: { 'line-color': c.primary, 'line-width': 4, 'line-opacity': 0.6 } }]
    if (editing.kind === 'line') {
      out.push({ id: 'draft', kind: 'line', data: lineGeo([{ id: 'draft', path: draft.path }]), paint: { 'line-color': c.accent, 'line-width': 4 } })
      out.push({ id: 'draft-points', kind: 'circle', data: pointGeo(draft.path.map((p) => ({ point: p, name: '' }))), paint: { 'circle-radius': 4, 'circle-color': c.accent } })
      out.push({ id: 'stops', kind: 'circle', data: pointGeo(draft.stops), paint: { 'circle-radius': 6, 'circle-color': c.bg, 'circle-stroke-color': c.accent, 'circle-stroke-width': 3 } })
    }
    const term = editing.kind === 'toda' ? terminal : toda?.terminal
    if (term) out.push({ id: 'terminal', kind: 'circle', data: pointGeo([{ point: term, name: 'Terminal' }]), paint: { 'circle-radius': 9, 'circle-color': c.primary, 'circle-stroke-color': c.bg, 'circle-stroke-width': 3 } })
    return out
  }, [toda, editing, draft, terminal])

  const onMapClick = (p: LngLat) => {
    if (editing.kind === 'toda') setTerminal(p)
    else if (editing.kind === 'line') setDraft(clickMode === 'path' ? addPoint(draft, p) : addStop(draft, `Stop ${draft.stops.length + 1}`, p))
  }

  const startLine = (line: LineOut | null) => {
    setDraft(line ? { name: line.name, path: line.path, stops: line.stops, isMain: line.isMain } : emptyDraft())
    setClickMode('path')
    setEditing({ kind: 'line', lineId: line?.id ?? null })
  }

  return (
    <>
      <PageHeader
        title="TODAs"
        sub="Terminals, route lines and presidents."
        actions={
          <Button
            onClick={() => {
              setSelected(null)
              setTerminal(null)
              setEditing({ kind: 'toda', id: null })
            }}
          >
            New TODA
          </Button>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[240px_1fr_320px]">
        <Card title="All TODAs">
          <QueryView q={list} isEmpty={(d) => d.length === 0} empty="No TODAs yet.">
            {(items) => (
              <ul className="flex flex-col gap-1">
                {items.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(t.id)
                        setEditing({ kind: 'none' })
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-body ${selected === t.id ? 'bg-primary text-onPrimary' : 'hover:bg-line/60'} ${focusRing}`}
                    >
                      <span>{t.name}</span>
                      {t.active ? null : <span className="text-caption opacity-80">off</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </QueryView>
        </Card>

        <div className="flex flex-col gap-2" data-tour="toda-lines">
          <MapCanvas label="TODA map" overlays={overlays} center={toda?.terminal ?? LUCENA_CENTRE} onMapClick={onMapClick} className="h-[600px] w-full overflow-hidden rounded-xl border border-line" />
          <p className="text-caption text-muted">
            {editing.kind === 'toda' ? 'Click the map to place the terminal.' : editing.kind === 'line' ? (clickMode === 'path' ? 'Click the map to add path points in order.' : 'Click the map to add a stop.') : 'Pick a TODA to see its lines.'}
          </p>
        </div>

        <div className="flex flex-col gap-4">
          {editing.kind === 'toda' ? (
            <Card title={editing.id ? 'Edit TODA' : 'New TODA'}>
              <TodaForm
                key={editing.id ?? 'new'}
                toda={editing.id ? toda : null}
                terminal={terminal}
                onCancel={() => setEditing({ kind: 'none' })}
                onSaved={(t) => {
                  setSelected(t.id)
                  setEditing({ kind: 'none' })
                }}
              />
            </Card>
          ) : editing.kind === 'line' && toda ? (
            <Card title={editing.lineId ? 'Edit line' : 'New line'}>
              <LineForm todaId={toda.id} line={toda.lines?.find((l) => l.id === editing.lineId) ?? null} draft={draft} setDraft={setDraft} clickMode={clickMode} setClickMode={setClickMode} onDone={() => setEditing({ kind: 'none' })} />
            </Card>
          ) : toda ? (
            <>
              <Card title={toda.name}>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-body">
                  <dt className="text-muted">Barangay</dt>
                  <dd>{toda.barangay || '—'}</dd>
                  <dt className="text-muted">Zone</dt>
                  <dd>{toda.zoneRadiusM || 100} m</dd>
                  <dt className="text-muted">Status</dt>
                  <dd>{toda.active ? <Badge tone="good">Active</Badge> : <Badge>Off</Badge>}</dd>
                </dl>
                <Button
                  className="mt-3"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setTerminal(toda.terminal)
                    setEditing({ kind: 'toda', id: toda.id })
                  }}
                >
                  Edit TODA
                </Button>
              </Card>
              <Card title="Lines">
                {toda.lines?.length ? (
                  <ul className="flex flex-col gap-2">
                    {toda.lines.map((l) => (
                      <li key={l.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-bg px-3 py-2">
                        <span className="text-body">
                          {l.name} {l.isMain ? <Badge tone="good">Main</Badge> : null}
                        </span>
                        <span className="flex gap-1">
                          <Button size="sm" variant="ghost" aria-label={`Edit ${l.name}`} onClick={() => startLine(l)}>
                            Edit
                          </Button>
                          <Button size="sm" variant="ghost" aria-label={`Delete ${l.name}`} onClick={() => (del.reset(), setDeleting(l))}>
                            Delete
                          </Button>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-caption text-muted">No lines yet.</p>
                )}
                <Button className="mt-3" size="sm" onClick={() => startLine(null)}>
                  Add line
                </Button>
              </Card>
              <President toda={toda} />
            </>
          ) : selected && detail.isPending ? null : (
            <Empty>Pick a TODA, or make a new one.</Empty>
          )}
        </div>
      </div>
      {deleting ? (
        <Dialog
          title={`Delete ${deleting.name}?`}
          onClose={() => setDeleting(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setDeleting(null)}>
                Cancel
              </Button>
              <Button variant="danger" loading={del.isPending} onClick={() => del.mutate(deleting.id)}>
                Delete
              </Button>
            </>
          }
        >
          <p className="text-body">The line disappears from the app's next TODA update. This can't be undone.</p>
          <ActionError error={del.error} />
        </Dialog>
      ) : null}
    </>
  )
}
