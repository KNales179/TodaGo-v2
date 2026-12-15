// The six sample TODAs (spec §16): real Lucena places and roads, invented names.
import type { LngLat, TodaLine } from '@todago/core'
import { TODAS_DATA } from './data/todas.ts'

export interface SampleStop {
  name: string
  point: LngLat
}
export interface SampleLine {
  name: string
  isMain: boolean
  path: LngLat[]
  stops: SampleStop[]
}
export interface SampleToda {
  key: string
  name: string
  barangay: string
  terminal: LngLat
  zoneRadiusM: number
  lines: SampleLine[]
}

export const SAMPLE_TODAS: SampleToda[] = TODAS_DATA

/** Core's shape for matchToda and driverZone; the main line goes first. */
export function toTodaLines(todas: SampleToda[], idOf: (key: string) => string): TodaLine[] {
  return todas.map((t) => {
    const lines = [...t.lines].sort((a, b) => Number(b.isMain) - Number(a.isMain))
    return {
      id: idOf(t.key),
      active: true,
      terminal: t.terminal,
      radiusMeters: t.zoneRadiusM,
      lines: lines.map((l) => l.path),
      stops: lines.flatMap((l) => l.stops.map((s) => s.point)),
    }
  })
}
