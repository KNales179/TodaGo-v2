import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeApi, renderSite } from './render.tsx'

const driverRow = { accountId: 'd1', name: 'Ben Reyes', phone: '+639181234567', plate: 'ABC 123', licenseNo: 'D01-23' }

describe('verifications', () => {
  it('approves a driver and drops the row', async () => {
    let rows = [driverRow]
    const api = fakeApi({ driverReviews: async () => ({ items: rows }), decideDriver: vi.fn(async () => ((rows = []), { ok: true })) })
    renderSite({ api, path: '/verifications' })
    const row = (await screen.findByText('Ben Reyes')).closest('tr')!
    await userEvent.click(within(row).getByRole('button', { name: 'Approve Ben Reyes' }))
    const dlg = screen.getByRole('dialog', { name: 'Approve Ben Reyes?' })
    await userEvent.type(within(dlg).getByLabelText('Note (optional)'), 'Docs clear')
    await userEvent.click(within(dlg).getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(api.decideDriver).toHaveBeenCalledWith('d1', { decision: 'approved', note: 'Docs clear' }))
    await waitFor(() => expect(screen.queryByText('Ben Reyes')).toBeNull())
  })

  it('shows the documents behind signed links', async () => {
    const api = fakeApi({
      driverReviews: async () => ({ items: [driverRow] }),
      documents: async () => ({ items: [{ purpose: 'id_photo', publicId: 'p1', at: '2026-12-14T07:00:00Z', url: 'https://res.cloudinary.com/x/id.jpg', expiresAt: '2026-12-14T08:10:00Z' }] }),
    })
    renderSite({ api, path: '/verifications' })
    await userEvent.click(await screen.findByRole('button', { name: 'Documents for Ben Reyes' }))
    const dlg = screen.getByRole('dialog', { name: 'Ben Reyes: documents' })
    expect(within(dlg).getByRole('link', { name: /ID photo/ }).getAttribute('href')).toBe('https://res.cloudinary.com/x/id.jpg')
    expect(api.documents).toHaveBeenCalledWith('d1')
  })

  it('the discounts tab lists discount requests', async () => {
    const api = fakeApi({ discountReviews: async () => ({ items: [{ accountId: 'p1', name: 'Ana Cruz', phone: '+63917', discount: { kind: 'student', validUntil: '2027-06-01T00:00:00Z' } }] }) })
    renderSite({ api, path: '/verifications?tab=discounts' })
    expect(await screen.findByText('Ana Cruz')).toBeTruthy()
    expect(screen.getByText('Student')).toBeTruthy()
  })

  it('says when the queue is empty', async () => {
    renderSite({ path: '/verifications' })
    expect(await screen.findByText('No drivers waiting for review.')).toBeTruthy()
  })
})
