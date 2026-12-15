// A TODA line being drawn on the map (spec §15): click to add points, undo, clear, named stops. Checked with the
// same schema the API uses.
import { LineBody } from '@todago/contracts'
import { issuesByPath } from '../../lib/issues.ts'

type LngLat = [number, number]
export interface LineDraft {
  name: string
  path: LngLat[]
  stops: { name: string; point: LngLat }[]
  isMain: boolean
}

export const emptyDraft = (): LineDraft => ({ name: '', path: [], stops: [], isMain: false })
export const addPoint = (d: LineDraft, p: LngLat): LineDraft => ({ ...d, path: [...d.path, p] })
export const undoPoint = (d: LineDraft): LineDraft => ({ ...d, path: d.path.slice(0, -1) })
export const clearPath = (d: LineDraft): LineDraft => ({ ...d, path: [] })
export const addStop = (d: LineDraft, name: string, point: LngLat): LineDraft => ({ ...d, stops: [...d.stops, { name, point }] })
export const removeStop = (d: LineDraft, i: number): LineDraft => ({ ...d, stops: d.stops.filter((_, j) => j !== i) })

export function draftErrors(d: LineDraft): Record<string, string> {
  const r = LineBody.safeParse(d)
  return r.success ? {} : issuesByPath(r.error.issues)
}
