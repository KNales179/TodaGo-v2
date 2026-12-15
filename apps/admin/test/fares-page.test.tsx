import { DEFAULT_FARE_CONFIG } from '@todago/core'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeApi, renderSite } from './render.tsx'

const v1 = { version: 1, config: DEFAULT_FARE_CONFIG, effectiveFrom: '2026-12-01T00:00:00Z', createdBy: null }
const v2 = { version: 2, config: { ...DEFAULT_FARE_CONFIG, regular: { ...DEFAULT_FARE_CONFIG.regular, baseFare: 22 } }, effectiveFrom: '2026-12-10T00:00:00Z', createdBy: 'a1' }

describe('fares page', () => {
  it('lists versions newest first with what changed', async () => {
    renderSite({ api: fakeApi({ fares: async () => ({ items: [v1, v2] }) }), path: '/fares' })
    const items = within(await screen.findByRole('list', { name: 'Fare versions' })).getAllByRole('listitem')
    expect(items[0]!.textContent).toContain('Version 2')
    expect(items[0]!.textContent).toContain('Regular base fare')
    expect(items[1]!.textContent).toContain('Version 1')
  })

  it('refuses a bad value without posting, then posts a good one', async () => {
    const api = fakeApi({ fares: async () => ({ items: [v1, v2] }), postFares: vi.fn(async () => ({ fares: { ...v2, version: 3 } })) })
    renderSite({ api, path: '/fares' })
    await userEvent.click(await screen.findByRole('button', { name: 'New version' }))
    const form = screen.getByRole('form', { name: 'New fare version' })
    const base = within(form).getByLabelText('Regular base fare (₱)')
    expect((base as HTMLInputElement).value).toBe('22')
    await userEvent.clear(base)
    await userEvent.type(base, '-5')
    await userEvent.click(within(form).getByRole('button', { name: 'Publish version' }))
    expect(within(form).getByText('Must be at least 0')).toBeTruthy()
    expect(api.postFares).not.toHaveBeenCalled()
    await userEvent.clear(base)
    await userEvent.type(base, '25')
    await userEvent.click(within(form).getByRole('button', { name: 'Publish version' }))
    await waitFor(() => expect(api.postFares).toHaveBeenCalledWith({ ...v2.config, regular: { ...v2.config.regular, baseFare: 25 } }))
  })
})
