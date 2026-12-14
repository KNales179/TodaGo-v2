import type { FareRow, FareTable } from './types.ts'

// Lucena City TFRO "Tricycle Minimum Fare", based on City Ordinance No. 2914, Series of 2025.
// Copied verbatim from the published matrix (km, regular per passenger, discounted, special per trip, discounted).
const PRINTED: [number, number, number, number, number][] = [
  [2, 20, 16, 60, 48],
  [3, 25, 20, 70, 56],
  [4, 30, 24, 80, 64],
  [5, 35, 28, 90, 72],
  [6, 40, 32, 100, 80],
  [7, 45, 36, 110, 88],
  [8, 50, 40, 120, 96],
  [9, 55, 44, 130, 104],
  [10, 60, 48, 140, 112],
  [11, 65, 52, 150, 120],
  [12, 70, 56, 160, 128],
  [13, 75, 60, 170, 136],
  [14, 80, 64, 180, 144],
  [15, 85, 68, 190, 152],
  [16, 90, 72, 200, 160],
  [17, 95, 76, 210, 168],
  [18, 100, 80, 220, 176],
  [19, 105, 84, 230, 184],
  [20, 110, 88, 240, 192],
]

const rows: FareRow[] = PRINTED.map(([km, regular, regularDiscounted, special, specialDiscounted]) => ({
  km,
  regular,
  regularDiscounted,
  special,
  specialDiscounted,
}))

export const LUCENA_2914: FareTable = {
  town: 'lucena',
  version: 1,
  ruleType: 'km-table',
  rounding: 'nearest-half-up',
  firstKm: 2,
  stepRegular: 5,
  stepSpecial: 10,
  discountRate: 0.8,
  rows,
  source: {
    ordinance: 'City Ordinance No. 2914',
    series: 2025,
    publisher: 'Lucena City Tricycle Franchising & Regulatory Office',
    checked: '2026-12-09',
    url: 'https://www.facebook.com/share/p/1EgFmiEXDK/',
    pageUrl: 'https://www.facebook.com/lucenacitytfro',
    hotlines: ['0939 547 1681', '0968 447 0556'],
  },
}
