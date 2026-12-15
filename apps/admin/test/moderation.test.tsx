import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeApi, renderSite } from './render.tsx'

const appeal = { id: 'ap1', accountId: 'p1', role: 'passenger', type: 'ban', restrictionReason: 'Spam bookings', text: 'It was my brother using my phone.', status: 'pending', note: null, at: '2026-12-14T07:00:00Z', decidedAt: null }
const report = { id: 'rp1', bookingId: 'b1', reporter: 'passenger', reporterId: 'p1', againstId: 'd1', kind: 'overcharging', text: 'Asked for ₱50', status: 'open', note: null, at: '2026-12-14T07:00:00Z', closedAt: null }

describe('appeals', () => {
  it('shows the appeal and its restriction, and approves with a note', async () => {
    const api = fakeApi({ appeals: vi.fn(async () => ({ items: [appeal] })) })
    renderSite({ api, path: '/appeals' })
    expect(await screen.findByText('It was my brother using my phone.')).toBeTruthy()
    expect(screen.getByText(/Spam bookings/)).toBeTruthy()
    expect(api.appeals).toHaveBeenCalledWith({ status: 'pending' })
    await userEvent.click(screen.getByRole('button', { name: 'Approve appeal ap1' }))
    const dlg = screen.getByRole('dialog')
    await userEvent.type(within(dlg).getByLabelText('Note (optional)'), 'One more chance')
    await userEvent.click(within(dlg).getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(api.decideAppeal).toHaveBeenCalledWith('ap1', { decision: 'approved', note: 'One more chance' }))
  })

  it('the decided tabs list past appeals', async () => {
    const api = fakeApi({ appeals: vi.fn(async () => ({ items: [] })) })
    renderSite({ api, path: '/appeals' })
    await userEvent.click(await screen.findByRole('radio', { name: 'Approved' }))
    await waitFor(() => expect(api.appeals).toHaveBeenLastCalledWith({ status: 'approved' }))
    expect(await screen.findByText('No approved appeals.')).toBeTruthy()
  })
})

describe('reports', () => {
  it('filters by status and resolves with a note', async () => {
    const api = fakeApi({ reports: vi.fn(async () => ({ items: [report] })) })
    renderSite({ api, path: '/reports' })
    expect(await screen.findByText('Asked for ₱50')).toBeTruthy()
    expect(screen.getByText('Overcharging')).toBeTruthy()
    expect(api.reports).toHaveBeenCalledWith({ status: 'open' })
    await userEvent.click(screen.getByRole('button', { name: 'Update report rp1' }))
    const dlg = screen.getByRole('dialog')
    await userEvent.selectOptions(within(dlg).getByLabelText('New status'), 'resolved')
    await userEvent.type(within(dlg).getByLabelText('Note (optional)'), 'Refund arranged')
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.patchReport).toHaveBeenCalledWith('rp1', { status: 'resolved', note: 'Refund arranged' }))
  })

  it('switching the filter asks for that status', async () => {
    const api = fakeApi({ reports: vi.fn(async () => ({ items: [] })) })
    renderSite({ api, path: '/reports' })
    await userEvent.click(await screen.findByRole('radio', { name: 'In progress' }))
    await waitFor(() => expect(api.reports).toHaveBeenLastCalledWith({ status: 'in_progress' }))
  })
})
