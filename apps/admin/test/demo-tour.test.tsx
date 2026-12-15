// Demo mode on the admin site (spec §16): the demo logins, the on-screen code, and the admin tour.
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ADMIN_TOUR } from '../src/features/tour/script.ts'
import { adminStep, TOUR_WAIT_MS } from '../src/features/tour/tour.logic.ts'
import { ApiFailure } from '../src/lib/api/http.ts'
import { fakeApi, renderSite } from './render.tsx'

vi.mock('../src/features/map/MapCanvas.tsx', () => import('./mapcanvas-mock.tsx'))

afterEach(() => vi.useRealTimers())

const LOGINS = {
  logins: [
    { role: 'passenger', email: 'passenger.demo@example.com', password: 'demo-todago', name: 'Bea Santos' },
    { role: 'admin', email: 'admin.demo@example.com', password: 'demo-todago', name: 'Demo Admin' },
  ],
}
const QUEUES = { needsAction: { driverReviews: 2, discountReviews: 1, openReports: 1, pendingAppeals: 0 }, today: { rides: 0, completed: 0, cancelled: 0, fareTotal: 0 }, now: { driversOnline: 0, activeRides: 0 } }

describe('admin sign-in in demo mode', () => {
  it('lists the demo admin login, and Use fills the fields', async () => {
    const api = fakeApi({ demo: async () => LOGINS })
    renderSite({ api, path: '/login', auth: { status: 'out', me: null } })
    expect(await screen.findByText('admin.demo@example.com')).toBeTruthy()
    expect(screen.queryByText('passenger.demo@example.com')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Use the demo admin login' }))
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('admin.demo@example.com')
    expect((screen.getByLabelText('Password') as HTMLInputElement).value).toBe('demo-todago')
  })

  it('shows nothing when the server is not in demo mode', async () => {
    const api = fakeApi({ demo: async () => { throw new ApiFailure(404, 'not_found') } })
    renderSite({ api, path: '/login', auth: { status: 'out', me: null } })
    await waitFor(() => expect(api.demo).toHaveBeenCalled())
    expect(screen.queryByText(/Demo logins/)).toBeNull()
  })

  it('after the password, shows the demo code and fills it in', async () => {
    const api = fakeApi({ demo: async () => LOGINS, login: async () => ({ mfa: 'verify', mfaToken: 'm1', demoCode: '482913' }) })
    renderSite({ api, path: '/login', auth: { status: 'out', me: null } })
    await userEvent.type(screen.getByLabelText('Email'), 'admin.demo@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'demo-todago')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText(/Demo code: 482913/)).toBeTruthy()
    expect((screen.getByLabelText('6-digit code') as HTMLInputElement).value).toBe('482913')
  })
})

describe('the admin tour', () => {
  it('is offered once after sign-in', async () => {
    const first = renderSite({ api: fakeApi({ stats: async () => QUEUES }) })
    expect(await screen.findByRole('button', { name: 'Take the tour' })).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('button', { name: 'Take the tour' })).toBeNull()
    first.unmount()
    renderSite({ api: fakeApi({ stats: async () => QUEUES }) })
    await screen.findByText('Needs action')
    expect(screen.queryByRole('button', { name: 'Take the tour' })).toBeNull()
  })

  it('starts on the dashboard, Next goes to the live map, Skip ends it', async () => {
    renderSite({ api: fakeApi({ stats: async () => QUEUES }) })
    await userEvent.click(await screen.findByRole('button', { name: 'Take the tour' }))
    const card = await screen.findByRole('dialog', { name: 'Tour' })
    expect(card.textContent).toContain(ADMIN_TOUR[0]!.text)
    expect(card.textContent).toContain(`1 of ${ADMIN_TOUR.length}`)
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(screen.getByRole('link', { name: 'Live map' }).getAttribute('aria-current')).toBe('page'))
    expect((await screen.findByRole('dialog', { name: 'Tour' })).textContent).toContain(ADMIN_TOUR[1]!.text)
    await userEvent.click(screen.getByRole('button', { name: 'Skip tour' }))
    expect(screen.queryByRole('dialog', { name: 'Tour' })).toBeNull()
  })

  it('"How TODA-GO works" in the rail starts it again', async () => {
    localStorage.setItem('todago.tourOffered', '1')
    renderSite({ api: fakeApi({ stats: async () => QUEUES }) })
    await userEvent.click(await screen.findByRole('button', { name: 'How TODA-GO works' }))
    expect((await screen.findByRole('dialog', { name: 'Tour' })).textContent).toContain(ADMIN_TOUR[0]!.text)
  })

  it('skips a step whose target does not appear within 2 s', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    // No stats: the dashboard never shows its queues, so the first step can't be shown.
    renderSite({ api: fakeApi({ stats: async () => { throw new ApiFailure(500, 'internal') } }) })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await user.click(await screen.findByRole('button', { name: 'Take the tour' }))
    expect(screen.queryByRole('dialog', { name: 'Tour' })).toBeNull()
    await act(async () => void vi.advanceTimersByTime(TOUR_WAIT_MS + 300))
    await waitFor(() => expect(screen.getByRole('link', { name: 'Live map' }).getAttribute('aria-current')).toBe('page'))
    expect((await screen.findByRole('dialog', { name: 'Tour' })).textContent).toContain(ADMIN_TOUR[1]!.text)
  })

  it('adminStep: shows the step when its target is there, waits up to 2 s, then skips', () => {
    expect(adminStep(ADMIN_TOUR, 0, () => true, 0)).toEqual({ kind: 'show', index: 0 })
    expect(adminStep(ADMIN_TOUR, 0, () => false, 1500)).toEqual({ kind: 'wait' })
    expect(adminStep(ADMIN_TOUR, 0, () => false, TOUR_WAIT_MS)).toEqual({ kind: 'skip' })
    // Only the step it's on counts: a later step's target on the same page doesn't jump ahead.
    expect(adminStep(ADMIN_TOUR, 0, (t) => t === ADMIN_TOUR[1]!.target, 0)).toEqual({ kind: 'wait' })
  })

  it('every step target is a data-tour on some page', () => {
    const SRC = join(__dirname, '..', 'src')
    const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : /\.tsx?$/.test(n) ? [join(dir, n)] : []))
    const found = new Set(files(SRC).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/(?:data-tour|tour)="([^"]+)"/g)].map((m) => m[1]!)))
    expect(ADMIN_TOUR.length).toBe(7)
    for (const s of ADMIN_TOUR) expect([...found], s.target).toContain(s.target)
  })
})
