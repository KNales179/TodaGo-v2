import type { AccountRowOut } from '@todago/contracts'
import { describe, expect, it } from 'vitest'
import { checkStatusForm, statusActions, untilFromDate } from '../src/features/accounts/status.logic.ts'

const row = (over: Partial<AccountRowOut>): AccountRowOut => ({ id: 'x', email: 'x@mail.com', roles: ['passenger'], status: 'active', statusReason: null, suspendedUntil: null, name: 'X', phone: null, createdAt: '2026-12-01T00:00:00Z', ...over })
const admin = { id: 'me', roles: ['admin' as const] }
const sup = { id: 'me', roles: ['superAdmin' as const] }

describe('status actions', () => {
  it('offers what fits the status', () => {
    expect(statusActions(row({}), admin)).toEqual(['suspend', 'ban'])
    expect(statusActions(row({ status: 'suspended' }), admin)).toEqual(['reactivate', 'ban'])
    expect(statusActions(row({ status: 'banned' }), admin)).toEqual(['reactivate'])
  })
  it('never offers anything on your own row', () => {
    expect(statusActions(row({ id: 'me', roles: ['superAdmin'] }), sup)).toEqual([])
  })
  it('admin rows are only for super admins', () => {
    expect(statusActions(row({ roles: ['admin'] }), admin)).toEqual([])
    expect(statusActions(row({ roles: ['admin'] }), sup)).toEqual(['suspend', 'ban'])
  })
})

describe('status form', () => {
  const now = new Date('2026-12-14T08:00:00Z')
  it('needs a reason', () => expect(checkStatusForm({ action: 'ban', reason: '  ' }, now)).toEqual({ reason: 'A reason is required' }))
  it('a suspension needs an end date in the future', () => {
    expect(checkStatusForm({ action: 'suspend', reason: 'Late', until: '' }, now)).toEqual({ until: 'Pick the last day of the suspension' })
    expect(checkStatusForm({ action: 'suspend', reason: 'Late', until: '2026-12-13' }, now)).toEqual({ until: 'Pick a day after today' })
    expect(checkStatusForm({ action: 'suspend', reason: 'Late', until: '2026-12-21' }, now)).toEqual({})
  })
  it('a suspension runs to the end of the chosen Lucena day', () => expect(untilFromDate('2026-12-21')).toBe('2026-12-21T15:59:59.000Z'))
})
