// The fares form (spec §2, §15): every field of FareConfigSchema as text boxes, checked with the API's schema
// before posting, and what changed between two versions.
import { FareConfigSchema } from '@todago/contracts'
import type { FareConfig } from '@todago/core'

type Rule = FareConfig['regular']
export interface RuleForm {
  baseKm: string
  baseFare: string
  addlPerKm: string
  chargeMode: Rule['chargeMode']
  shortKm: string
  shortFare: string
}
export interface FareForm {
  regular: RuleForm
  special: RuleForm
  discounts: { enabled: boolean; percent: string; appliesTo: FareConfig['discounts']['appliesTo'] }
}

const s = (n: number | undefined) => (n === undefined ? '' : String(n))
const ruleToForm = (r: Rule): RuleForm => ({ baseKm: s(r.baseKm), baseFare: s(r.baseFare), addlPerKm: s(r.addlPerKm), chargeMode: r.chargeMode, shortKm: s(r.shortKm), shortFare: s(r.shortFare) })

export const configToForm = (c: FareConfig): FareForm => ({
  regular: ruleToForm(c.regular),
  special: ruleToForm(c.special),
  discounts: { enabled: c.discounts.enabled, percent: s(c.discounts.percent), appliesTo: [...c.discounts.appliesTo] },
})

/** An empty box is NaN (the schema says "Enter a number"), never a silent 0. */
const num = (v: string) => (v.trim() === '' ? Number.NaN : Number(v))

function formToRule(f: RuleForm): Rule {
  const r: Rule = { baseKm: num(f.baseKm), baseFare: num(f.baseFare), addlPerKm: num(f.addlPerKm), chargeMode: f.chargeMode }
  if (f.shortKm.trim() !== '') r.shortKm = num(f.shortKm)
  if (f.shortFare.trim() !== '') r.shortFare = num(f.shortFare)
  return r
}

export const formToConfig = (f: FareForm): FareConfig => ({
  regular: formToRule(f.regular),
  special: formToRule(f.special),
  discounts: { enabled: f.discounts.enabled, percent: num(f.discounts.percent), appliesTo: f.discounts.appliesTo },
})

interface Issue {
  code: string
  path: PropertyKey[]
  message: string
  minimum?: number | bigint
  maximum?: number | bigint
  inclusive?: boolean
}

function say(i: Issue): string {
  if (i.code === 'invalid_type') return 'Enter a number'
  if (i.code === 'too_small') return i.inclusive === false ? `Must be more than ${i.minimum}` : `Must be at least ${i.minimum}`
  if (i.code === 'too_big') return `At most ${i.maximum}`
  if (i.code === 'invalid_format' || i.code === 'not_multiple_of') return 'Enter a whole number'
  return i.message
}

/** `{ 'regular.baseFare': 'Must be at least 0' }`, one message per field. */
export function fareErrors(c: FareConfig): Record<string, string> {
  const r = FareConfigSchema.safeParse(c)
  if (r.success) return {}
  const out: Record<string, string> = {}
  for (const i of r.error.issues as unknown as Issue[]) out[i.path.map(String).join('.')] ??= say(i)
  return out
}

/** The dotted paths whose values differ (arrays compared whole). */
export function fareDiff(a: FareConfig, b: FareConfig): string[] {
  const out: string[] = []
  const walk = (x: unknown, y: unknown, path: string) => {
    if (x && y && typeof x === 'object' && typeof y === 'object' && !Array.isArray(x) && !Array.isArray(y)) {
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k], path ? `${path}.${k}` : k)
    } else if (JSON.stringify(x) !== JSON.stringify(y)) out.push(path)
  }
  walk(a, b, '')
  return out
}

export const FIELD_LABEL: Record<string, string> = {
  baseKm: 'base distance (km)',
  baseFare: 'base fare (₱)',
  addlPerKm: 'each extra km (₱)',
  chargeMode: 'charged',
  shortKm: 'short trip up to (km)',
  shortFare: 'short trip fare (₱)',
}

/** "regular.baseFare" as "Regular base fare". */
export function pathLabel(path: string): string {
  const [group, field] = path.split('.')
  if (group === 'discounts') return field === 'appliesTo' ? 'Discount applies to' : field === 'percent' ? 'Discount percent' : 'Discounts on/off'
  const label = (FIELD_LABEL[field ?? ''] ?? field ?? '').replace(/ \(.*\)$/, '')
  return `${group === 'regular' ? 'Regular' : 'Special'} ${label}`
}
