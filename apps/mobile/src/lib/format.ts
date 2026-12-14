// Money and distance as people read them. Plain code, not Intl, so every Android phone prints the same.

/** ₱25, ₱25.50, ₱1,250. */
export function peso(n: number): string {
  const cents = Math.round(n * 100)
  const whole = Math.floor(Math.abs(cents) / 100)
  const frac = Math.abs(cents) % 100
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${cents < 0 ? '−' : ''}₱${grouped}${frac ? `.${String(frac).padStart(2, '0')}` : ''}`
}

/** 2.8 (km, one decimal). */
export const km = (m: number) => (Math.round(m / 100) / 10).toFixed(1)
