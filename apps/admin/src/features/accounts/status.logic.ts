// Who may be suspended, banned or reactivated from the accounts page, and what the form needs (spec §12, §15).
import type { AccountRowOut, Role } from '@todago/contracts'
import { isStaff, isSuper } from '../../lib/auth.logic.ts'

export type StatusAction = 'suspend' | 'ban' | 'reactivate'

/** None on your own row; none on an admin's row unless you are a super admin (the API refuses both). */
export function statusActions(row: AccountRowOut, me: { id: string; roles: readonly Role[] }): StatusAction[] {
  if (row.id === me.id) return []
  if (isStaff(row.roles) && !isSuper(me.roles)) return []
  if (row.status === 'active') return ['suspend', 'ban']
  if (row.status === 'suspended') return ['reactivate', 'ban']
  return ['reactivate']
}

export interface StatusForm {
  action: StatusAction
  reason: string
  /** `YYYY-MM-DD`, the suspension's last day (Lucena). */
  until?: string
}

/** The end of that Lucena day (23:59:59 at UTC+8), as an ISO instant. */
export const untilFromDate = (day: string): string => new Date(`${day}T23:59:59+08:00`).toISOString()

export function checkStatusForm(f: StatusForm, now: Date): Record<string, string> {
  const errors: Record<string, string> = {}
  if (!f.reason.trim()) errors.reason = 'A reason is required'
  if (f.action === 'suspend') {
    if (!f.until) errors.until = 'Pick the last day of the suspension'
    else {
      // The chosen day must start after now: a suspension always lasts at least until tomorrow ends.
      const dayStart = Date.parse(`${f.until}T00:00:00+08:00`)
      if (Number.isNaN(dayStart) || dayStart <= now.getTime()) errors.until = 'Pick a day after today'
    }
  }
  return errors
}
