// The colour-day schedule (spec §13, §15): which trike colours may take rides when, as a week of segments.
import type { Schedule as Week, SegmentAllowed } from '@todago/core'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useApi } from '../app/context.tsx'
import { ActionError, useAction } from '../components/actions.tsx'
import { Button, Card, focusRing, PageHeader, QueryView } from '../components/ui.tsx'
import { addSegment, emptyWeek, removeSegment, scheduleErrors, setSegment, WEEK_DAYS, type Day } from '../features/schedule/schedule.logic.ts'

const DAY: Record<Day, string> = { monday: 'Monday', tuesday: 'Tuesday', wednesday: 'Wednesday', thursday: 'Thursday', friday: 'Friday', saturday: 'Saturday', sunday: 'Sunday' }
const ALLOWED: Record<SegmentAllowed, string> = { both: 'Both colours', yellow: 'Yellow only', green: 'Green only', none: 'No rides' }
const cell = `rounded-md border border-line bg-bg px-2 py-1 text-caption text-ink aria-[invalid=true]:border-error ${focusRing}`

function Editor({ initial }: { initial: Week | null }) {
  const api = useApi()
  const [week, setWeek] = useState<Week>(initial ?? emptyWeek())
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useAction((w: Week) => api.putSchedule(w), [['schedule']])
  useEffect(() => setWeek(initial ?? emptyWeek()), [initial])

  const submit = () => {
    const e = scheduleErrors(week)
    setErrors(e)
    if (!Object.keys(e).length) save.mutate(week)
  }

  return (
    <div className="flex flex-col gap-4">
      {initial === null ? <p className="text-body text-muted">No schedule yet: every colour may take rides at any time until one is saved.</p> : null}
      {WEEK_DAYS.map((d) => (
        <Card key={d}>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-display text-body font-bold text-ink">{DAY[d]}</h2>
            <Button size="sm" variant="ghost" aria-label={`Add time on ${DAY[d]}`} onClick={() => setWeek(addSegment(week, d))}>
              Add time
            </Button>
          </div>
          {week.days[d].length === 0 ? <p className="text-caption text-muted">Nothing set (no limits).</p> : null}
          <ul className="flex flex-col gap-2">
            {week.days[d].map((s, i) => {
              const k = `${d}.${i}`
              const n = `${DAY[d]} ${i + 1}`
              return (
                <li key={i} className="flex flex-wrap items-center gap-2">
                  <input aria-label={`${n} start`} aria-invalid={errors[`${k}.start`] ? true : undefined} value={s.start} maxLength={5} onChange={(e) => setWeek(setSegment(week, d, i, { start: e.target.value }))} className={`${cell} w-20`} />
                  <span className="text-caption text-muted">to</span>
                  <input aria-label={`${n} end`} aria-invalid={errors[`${k}.end`] ? true : undefined} value={s.end} maxLength={5} onChange={(e) => setWeek(setSegment(week, d, i, { end: e.target.value }))} className={`${cell} w-20`} />
                  <select aria-label={`${n} allowed`} value={s.allowed} onChange={(e) => setWeek(setSegment(week, d, i, { allowed: e.target.value as SegmentAllowed }))} className={cell}>
                    {(Object.keys(ALLOWED) as SegmentAllowed[]).map((a) => (
                      <option key={a} value={a}>
                        {ALLOWED[a]}
                      </option>
                    ))}
                  </select>
                  <Button size="sm" variant="ghost" aria-label={`Remove ${n}`} onClick={() => setWeek(removeSegment(week, d, i))}>
                    Remove
                  </Button>
                  {errors[`${k}.start`] || errors[`${k}.end`] ? <span className="text-caption text-error">{errors[`${k}.start`] ?? errors[`${k}.end`]}</span> : null}
                </li>
              )
            })}
          </ul>
        </Card>
      ))}
      <div className="flex items-center gap-3">
        <Button onClick={submit} loading={save.isPending}>
          Save schedule
        </Button>
        {Object.keys(errors).length ? <span className="text-caption text-error">Fix the times marked in red.</span> : null}
        {save.isSuccess ? <span className="text-caption text-primary">Saved. Drivers see it on their next check.</span> : null}
      </div>
      <ActionError error={save.error} />
    </div>
  )
}

export function Schedule() {
  const api = useApi()
  const q = useQuery({ queryKey: ['schedule'], queryFn: async () => (await api.schedule()).schedule })
  return (
    <>
      <PageHeader title="Schedule" sub="Times are Lucena time, HH:mm (24:00 for midnight at the end of a day)." />
      <QueryView q={q}>{(s) => <Editor initial={s} />}</QueryView>
    </>
  )
}
