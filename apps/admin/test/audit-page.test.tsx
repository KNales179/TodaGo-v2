import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeApi, renderSite } from './render.tsx'

const row = (id: string, action: string) => ({ id, actorId: 'a1', action, targetType: 'account', targetId: 't1', details: { reason: 'Fake bookings' }, at: '2026-12-14T07:00:00Z', actor: { email: 'staff@todago.ph', name: 'Staff One' } })
const page1 = Array.from({ length: 50 }, (_, i) => row(`r${i}`, i === 0 ? 'account.banned' : 'driver.approved'))

describe('audit log', () => {
  it('shows who did what, and pages with Older', async () => {
    const api = fakeApi({ audit: vi.fn(async (q: { before?: string }) => ({ items: q.before ? [row('old', 'fares.created')] : page1 })) })
    renderSite({ api, path: '/audit' })
    expect(await screen.findByText('Banned an account')).toBeTruthy()
    expect(screen.getAllByText('Staff One').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Fake bookings/).length).toBeGreaterThan(0)
    await userEvent.click(screen.getByRole('button', { name: 'Older' }))
    await waitFor(() => expect(api.audit).toHaveBeenLastCalledWith({ before: 'r49', action: undefined, actorId: undefined, limit: 50 }))
    expect(await screen.findByText('Published fares')).toBeTruthy()
  })

  it('filters by action', async () => {
    const api = fakeApi({ audit: vi.fn(async () => ({ items: [] })) })
    renderSite({ api, path: '/audit' })
    await userEvent.selectOptions(await screen.findByLabelText('Action'), 'admin.')
    await waitFor(() => expect(api.audit).toHaveBeenLastCalledWith({ before: undefined, action: 'admin.', actorId: undefined, limit: 50 }))
    expect(await screen.findByText('No matching actions.')).toBeTruthy()
  })

  it("filters to one admin's actions and clears it", async () => {
    const api = fakeApi({ audit: vi.fn(async () => ({ items: [row('r1', 'driver.approved')] })) })
    renderSite({ api, path: '/audit' })
    await userEvent.click(await screen.findByRole('button', { name: 'Only Staff One' }))
    await waitFor(() => expect(api.audit).toHaveBeenLastCalledWith({ before: undefined, action: undefined, actorId: 'a1', limit: 50 }))
    await userEvent.click(screen.getByRole('button', { name: 'Show every admin' }))
    await waitFor(() => expect(api.audit).toHaveBeenLastCalledWith({ before: undefined, action: undefined, actorId: undefined, limit: 50 }))
  })
})
