import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MAP_CLICK_POINT } from './mapcanvas-mock.tsx'
import { fakeApi, renderSite } from './render.tsx'

vi.mock('../src/features/map/MapCanvas.tsx', () => import('./mapcanvas-mock.tsx'))

const toda = { id: 't1', name: 'Market TODA', terminal: [121.61, 13.93] as [number, number], zoneRadiusM: 0, barangay: 'Poblacion', active: true }
const withLines = { ...toda, lines: [{ id: 'l1', todaId: 't1', name: 'Main line', path: [[121.61, 13.93], [121.62, 13.94]] as [number, number][], stops: [], isMain: true }] }

describe('TODAs', () => {
  it('creates a TODA with its terminal picked on the map', async () => {
    const api = fakeApi({ todas: async () => ({ items: [] }), createToda: vi.fn(async () => ({ toda: { ...toda, id: 't9' } })) })
    renderSite({ api, path: '/todas' })
    await userEvent.click(await screen.findByRole('button', { name: 'New TODA' }))
    const form = screen.getByRole('form', { name: 'TODA details' })
    await userEvent.type(within(form).getByLabelText('Name'), 'Pier TODA')
    await userEvent.type(within(form).getByLabelText('Barangay'), 'Dalahican')
    await userEvent.click(screen.getByRole('button', { name: 'map-click' }))
    await userEvent.click(within(form).getByRole('button', { name: 'Save TODA' }))
    await waitFor(() => expect(api.createToda).toHaveBeenCalledWith({ name: 'Pier TODA', barangay: 'Dalahican', terminal: MAP_CLICK_POINT, zoneRadiusM: 0, active: true }))
  })

  it('draws a new line point by point and saves it', async () => {
    const api = fakeApi({ todas: async () => ({ items: [toda] }), toda: async () => ({ toda: withLines }) })
    renderSite({ api, path: '/todas' })
    await userEvent.click(await screen.findByRole('button', { name: 'Market TODA' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Add line' }))
    const form = screen.getByRole('form', { name: 'Line' })
    await userEvent.type(within(form).getByLabelText('Line name'), 'Pier loop')
    await userEvent.click(screen.getByRole('button', { name: 'map-click' }))
    expect(within(form).getByRole('button', { name: 'Save line' })).toHaveProperty('disabled', false)
    await userEvent.click(within(form).getByRole('button', { name: 'Save line' }))
    expect(within(form).getByText('A line needs at least 2 points')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'map-click' }))
    await userEvent.click(within(form).getByRole('button', { name: 'Save line' }))
    await waitFor(() => expect(api.addLine).toHaveBeenCalledWith('t1', { name: 'Pier loop', path: [MAP_CLICK_POINT, MAP_CLICK_POINT], stops: [], isMain: false }))
  })

  it('deletes a line after a confirm', async () => {
    const api = fakeApi({ todas: async () => ({ items: [toda] }), toda: async () => ({ toda: withLines }) })
    renderSite({ api, path: '/todas' })
    await userEvent.click(await screen.findByRole('button', { name: 'Market TODA' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Main line' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(api.deleteLine).toHaveBeenCalledWith('l1'))
  })

  it("appoints a president from the TODA's member drivers", async () => {
    const member = { id: 'd1', email: 'ben@mail.com', roles: ['driver'], status: 'active', statusReason: null, suspendedUntil: null, name: 'Ben Reyes', phone: null, createdAt: '2026-12-01T00:00:00Z' }
    const api = fakeApi({ todas: async () => ({ items: [toda] }), toda: async () => ({ toda: withLines }), accounts: vi.fn(async () => ({ items: [member], nextBefore: null })) })
    renderSite({ api, path: '/todas' })
    await userEvent.click(await screen.findByRole('button', { name: 'Market TODA' }))
    const pres = await screen.findByRole('region', { name: 'President' })
    await waitFor(() => expect(within(pres).getByRole('option', { name: 'Ben Reyes' })).toBeTruthy())
    expect(api.accounts).toHaveBeenCalledWith({ todaId: 't1' })
    await userEvent.selectOptions(within(pres).getByLabelText('Member driver'), 'd1')
    await userEvent.click(within(pres).getByRole('button', { name: 'Appoint' }))
    await waitFor(() => expect(api.setPresident).toHaveBeenCalledWith('t1', 'd1'))
  })
})

describe('schedule page', () => {
  it('validates and saves the week', async () => {
    const api = fakeApi({ schedule: async () => ({ schedule: null }), putSchedule: vi.fn(async (s: unknown) => ({ schedule: s })) })
    renderSite({ api, path: '/schedule' })
    await userEvent.click(await screen.findByRole('button', { name: 'Add time on Monday' }))
    await userEvent.selectOptions(screen.getByLabelText('Monday 1 allowed'), 'yellow')
    await userEvent.click(screen.getByRole('button', { name: 'Save schedule' }))
    await waitFor(() => expect(api.putSchedule).toHaveBeenCalled())
    const sent = (api.putSchedule as unknown as { mock: { calls: [{ days: Record<string, unknown[]> }][] } }).mock.calls[0]![0]
    expect(sent.days.monday).toEqual([{ start: '00:00', end: '24:00', allowed: 'yellow' }])
  })
})
