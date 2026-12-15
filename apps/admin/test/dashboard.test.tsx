import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { fakeApi, renderSite } from './render.tsx'

const stats = {
  needsAction: { driverReviews: 3, discountReviews: 2, openReports: 1, pendingAppeals: 4 },
  today: { rides: 12, completed: 9, cancelled: 2, fareTotal: 345.5 },
  now: { driversOnline: 7, activeRides: 3 },
}

describe('dashboard', () => {
  it('leads with what needs action, linking to each queue', async () => {
    renderSite({ api: fakeApi({ stats: async () => stats }) })
    const needs = await screen.findByRole('region', { name: 'Needs action' })
    const link = (name: RegExp) => within(needs).getByRole('link', { name })
    expect(link(/3 driver verifications/).getAttribute('href')).toBe('/verifications?tab=drivers')
    expect(link(/2 discount IDs/).getAttribute('href')).toBe('/verifications?tab=discounts')
    expect(link(/1 open report/).getAttribute('href')).toBe('/reports')
    expect(link(/4 appeals/).getAttribute('href')).toBe('/appeals')
  })

  it("shows today's numbers and what's happening now", async () => {
    renderSite({ api: fakeApi({ stats: async () => stats }) })
    const today = await screen.findByRole('region', { name: 'Today' })
    expect(within(today).getByText('12')).toBeTruthy()
    expect(within(today).getByText('₱345.50')).toBeTruthy()
    const now = screen.getByRole('region', { name: 'Right now' })
    expect(within(now).getByText('7')).toBeTruthy()
  })

  it('says when nothing needs action', async () => {
    renderSite()
    expect(await screen.findByText('Nothing waiting. Nice.')).toBeTruthy()
  })
})
