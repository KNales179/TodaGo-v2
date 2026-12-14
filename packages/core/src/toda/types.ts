import type { LngLat } from '../geo/types.ts'

export interface TodaLine {
  id: string
  active: boolean
  terminal: LngLat
  /** Driver-zone radius around the terminal; 0 means the default (100 m). */
  radiusMeters: number
  /** Route lines the TODA runs; the first is the main line. */
  lines: LngLat[][]
  /** Final destinations and served destinations. */
  stops: LngLat[]
}

export type Zone = 'INTODA' | 'NEARTODA' | 'FAR'

export interface TodaMatch {
  todaId: string | null
  candidateIds: string[]
  zone: Zone
}
