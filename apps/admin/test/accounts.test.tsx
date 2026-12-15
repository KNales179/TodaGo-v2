import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeApi, ME_ID, renderSite } from './render.tsx'

const rows = [
  { id: 'p1', email: 'ana@mail.com', roles: ['passenger'], status: 'active', statusReason: null, suspendedUntil: null, name: 'Ana Cruz', phone: '+639171234567', createdAt: '2026-12-01T00:00:00Z' },
  { id: ME_ID, email: 'me@todago.ph', roles: ['admin'], status: 'active', statusReason: null, suspendedUntil: null, name: 'Me Admin', phone: null, createdAt: '2026-12-01T00:00:00Z' },
]

describe('accounts', () => {
  it('searches with the filters', async () => {
    const api = fakeApi({ accounts: vi.fn(async () => ({ items: rows, nextBefore: null })) })
    renderSite({ api, path: '/accounts' })
    await screen.findByText('Ana Cruz')
    await userEvent.type(screen.getByLabelText('Search'), 'ana')
    await userEvent.selectOptions(screen.getByLabelText('Role'), 'driver')
    await userEvent.click(screen.getByRole('button', { name: 'Search' }))
    await waitFor(() => expect(api.accounts).toHaveBeenLastCalledWith({ q: 'ana', role: 'driver', status: undefined, before: undefined }))
  })

  it('suspends with a reason and an end date', async () => {
    const api = fakeApi({ accounts: async () => ({ items: rows, nextBefore: null }) })
    renderSite({ api, path: '/accounts' })
    const row = (await screen.findByText('Ana Cruz')).closest('tr')!
    await userEvent.click(within(row).getByRole('button', { name: 'Suspend Ana Cruz' }))
    const dlg = screen.getByRole('dialog', { name: 'Suspend Ana Cruz' })
    await userEvent.click(within(dlg).getByRole('button', { name: 'Suspend' }))
    expect(within(dlg).getByText('A reason is required')).toBeTruthy()
    expect(api.setStatus).not.toHaveBeenCalled()
    await userEvent.type(within(dlg).getByLabelText('Reason'), 'Repeated no-shows')
    await userEvent.type(within(dlg).getByLabelText('Last day'), '2099-01-31')
    await userEvent.click(within(dlg).getByRole('button', { name: 'Suspend' }))
    await waitFor(() => expect(api.setStatus).toHaveBeenCalledWith('p1', { status: 'suspended', reason: 'Repeated no-shows', until: '2099-01-31T15:59:59.000Z' }))
  })

  it('offers nothing on your own row', async () => {
    renderSite({ api: fakeApi({ accounts: async () => ({ items: rows, nextBefore: null }) }), path: '/accounts' })
    await screen.findByText('Ana Cruz')
    const mine = within(screen.getByRole('table')).getByText('Me Admin').closest('tr')!
    expect(within(mine).queryAllByRole('button')).toHaveLength(0)
  })

  it('loads older accounts', async () => {
    const api = fakeApi({ accounts: vi.fn(async (q: { before?: string }) => (q.before ? { items: [], nextBefore: null } : { items: rows, nextBefore: 'p1' })) })
    renderSite({ api, path: '/accounts' })
    await userEvent.click(await screen.findByRole('button', { name: 'Load more' }))
    await waitFor(() => expect(api.accounts).toHaveBeenLastCalledWith(expect.objectContaining({ before: 'p1' })))
  })
})
