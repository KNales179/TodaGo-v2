export type TripKind = 'regular' | 'special'

/** One printed row of a fare matrix: the fare for trips charged at `km`. */
export interface FareRow {
  km: number
  regular: number
  regularDiscounted: number
  special: number
  specialDiscounted: number
}

export interface FareSource {
  ordinance: string
  series: number
  publisher: string
  /** ISO date the table was last checked against the published matrix. */
  checked: string
  url: string
  pageUrl: string
  hotlines: string[]
}

export interface FareTable {
  town: 'lucena'
  version: number
  ruleType: 'km-table'
  rounding: 'nearest-half-up'
  firstKm: 2
  stepRegular: number
  stepSpecial: number
  /** What a student, senior or PWD pays, as a share of the full fare. */
  discountRate: number
  rows: FareRow[]
  source: FareSource
}

export interface FareResult {
  distanceM: number
  chargedKm: number
  trip: TripKind
  discounted: boolean
  amount: number
  beyondTable: boolean
}
