import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeApi, renderSite } from './render.tsx'

const ride = {
  id: 'b1', kind: 'CLASSIC', status: 'on_trip', partySize: 1, seats: 1,
  pickup: { point: [121.6, 13.9], label: 'Public Market' }, dropoff: { point: [121.61, 13.91], label: 'SM City Lucena' },
  route: [], distanceM: 2400, todaId: null, zone: 'NEAR', fare: { total: 30 }, faresVersion: 1,
  payment: { method: 'cash', gcashNumber: null, claimedAt: null, confirmedAt: null }, bookedFor: null, stops: [],
  requestedAt: '2026-12-14T07:00:00Z', acceptedAt: '2026-12-14T07:01:00Z', finishedAt: null, cancelReason: null, meterM: null,
  driver: { id: 'd1', name: 'Ben Reyes', phone: '+63918', plate: 'ABC 123', trikeColor: 'yellow', rating: 4.8 }, passenger: { name: 'Ana Cruz', phone: '+63917' }, allowed: [],
}
const events = [
  { from: null, to: 'requested', event: 'book', actorKind: 'passenger', actorId: 'p1', reason: null, at: '2026-12-14T07:00:00Z' },
  { from: 'requested', to: 'assigned', event: 'accept', actorKind: 'driver', actorId: 'd1', reason: null, at: '2026-12-14T07:01:00Z' },
]

describe('rides', () => {
  it('opens a ride and replays its events', async () => {
    const api = fakeApi({ bookings: vi.fn(async () => ({ items: [ride] })), bookingEvents: vi.fn(async () => ({ items: events })) })
    renderSite({ api, path: '/rides' })
    await userEvent.click(await screen.findByRole('button', { name: 'Open ride b1' }))
    const panel = await screen.findByRole('dialog', { name: /Public Market → SM City Lucena/ })
    const steps = await within(panel).findAllByRole('listitem')
    expect(steps).toHaveLength(2)
    expect(steps[1]!.textContent).toMatch(/Driver accepted/)
    expect(api.bookingEvents).toHaveBeenCalledWith('b1')
  })

  it('cancels an active ride only with a reason', async () => {
    const api = fakeApi({ bookings: async () => ({ items: [ride] }), bookingEvents: async () => ({ items: events }) })
    renderSite({ api, path: '/rides' })
    await userEvent.click(await screen.findByRole('button', { name: 'Open ride b1' }))
    const panel = await screen.findByRole('dialog')
    await userEvent.click(within(panel).getByRole('button', { name: 'Cancel ride' }))
    expect(within(panel).getByText('A reason is required')).toBeTruthy()
    expect(api.cancelBooking).not.toHaveBeenCalled()
    await userEvent.type(within(panel).getByLabelText('Reason for cancelling'), 'Passenger reported unsafe driving')
    await userEvent.click(within(panel).getByRole('button', { name: 'Cancel ride' }))
    await waitFor(() => expect(api.cancelBooking).toHaveBeenCalledWith('b1', 'Passenger reported unsafe driving'))
  })

  it('filters by status', async () => {
    const api = fakeApi({ bookings: vi.fn(async () => ({ items: [] })) })
    renderSite({ api, path: '/rides' })
    await userEvent.selectOptions(await screen.findByLabelText('Status'), 'cancelled')
    await waitFor(() => expect(api.bookings).toHaveBeenLastCalledWith({ status: 'cancelled' }))
  })
})
