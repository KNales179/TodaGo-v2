// How the admin site writes times and money: Lucena time (UTC+8), pesos.
const dateTime = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const money = new Intl.NumberFormat('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const dateOnly = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' })

/** The Lucena calendar day, e.g. "Dec 14, 2026". */
export const day = (iso: string): string => dateOnly.format(new Date(iso))

export const when = (iso: string): string => dateTime.format(new Date(iso))

export const peso = (n: number): string => `₱${money.format(n)}`

export function ago(iso: string, now: Date = new Date()): string {
  const s = Math.max(0, (now.getTime() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} d ago`
}
