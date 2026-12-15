import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeApi, renderSite } from './render.tsx'

vi.mock('../src/features/map/MapCanvas.tsx', () => import('./mapcanvas-mock.tsx'))

describe('live map page', () => {
  it('counts drivers and rides and opens a driver card on click', async () => {
    const api = fakeApi({
      live: async () => ({
        drivers: [{ accountId: 'd1', name: 'Ben Reyes', plate: 'ABC 123', trikeColor: 'green', point: [121.6, 13.9], capacityUsed: 2, capacityTotal: 4, lastSeenAt: new Date().toISOString() }],
        rides: [{ id: 'r1', status: 'on_trip', pickup: { point: [121.6, 13.9], label: 'Market' }, dropoff: { point: [121.61, 13.91], label: 'SM City' }, driverAccountId: 'd1' }],
      }),
    })
    renderSite({ api, path: '/live' })
    expect(await screen.findByText(/1 drivers online · 1 active rides/)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'drivers:0' }))
    expect(screen.getByText('Ben Reyes')).toBeTruthy()
    expect(screen.getByText('2 of 4')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'rides:0' }))
    expect(screen.getByText('SM City')).toBeTruthy()
  })
})
