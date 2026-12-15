import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeApi, ME_ID, renderSite } from './render.tsx'

const admins = [
  { id: ME_ID, email: 'me@todago.ph', name: 'Me Admin', roles: ['superAdmin'], status: 'active', createdAt: '2026-12-01T00:00:00Z' },
  { id: 'a2', email: 'kim@todago.ph', name: 'Kim Santos', roles: ['admin'], status: 'active', createdAt: '2026-12-02T00:00:00Z' },
]

describe('admins page', () => {
  it('lists admins, with no Remove on your own row', async () => {
    renderSite({ roles: ['superAdmin'], path: '/admins', api: fakeApi({ admins: async () => ({ items: admins }) }) })
    const table = await screen.findByRole('table')
    const mine = within(table).getByText('me@todago.ph').closest('tr')!
    expect(within(mine).queryByRole('button')).toBeNull()
    expect(within(table).getByRole('button', { name: 'Remove Kim Santos' })).toBeTruthy()
  })

  it('removes after a confirm', async () => {
    const api = fakeApi({ admins: async () => ({ items: admins }) })
    renderSite({ roles: ['superAdmin'], path: '/admins', api })
    await userEvent.click(await screen.findByRole('button', { name: 'Remove Kim Santos' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(api.removeAdmin).toHaveBeenCalledWith('a2'))
  })

  it('adds an admin with email, name and a temporary password', async () => {
    const api = fakeApi({ admins: async () => ({ items: admins }), createAdmin: vi.fn(async () => ({ account: {} })) })
    renderSite({ roles: ['superAdmin'], path: '/admins', api })
    await userEvent.click(await screen.findByRole('button', { name: 'Add admin' }))
    const dlg = screen.getByRole('dialog', { name: 'Add admin' })
    await userEvent.type(within(dlg).getByLabelText('Email'), 'new@todago.ph')
    await userEvent.type(within(dlg).getByLabelText('Name'), 'New Person')
    await userEvent.type(within(dlg).getByLabelText('Temporary password'), 'short')
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add' }))
    expect(within(dlg).getByText('At least 8 characters')).toBeTruthy()
    await userEvent.clear(within(dlg).getByLabelText('Temporary password'))
    await userEvent.type(within(dlg).getByLabelText('Temporary password'), 'long-enough-1')
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(api.createAdmin).toHaveBeenCalledWith({ email: 'new@todago.ph', name: 'New Person', password: 'long-enough-1' }))
  })
})
