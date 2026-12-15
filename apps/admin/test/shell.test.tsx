import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderSite } from './render.tsx'

describe('site shell', () => {
  it('a plain admin sees every page but Admins', async () => {
    renderSite({ roles: ['admin'] })
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    for (const name of ['Dashboard', 'Live map', 'Verifications', 'Accounts', 'Appeals', 'Reports', 'TODAs', 'Schedule', 'Fares', 'Rides', 'Audit log'])
      expect(nav.querySelector(`a[aria-label^="${name}"]`), name).not.toBeNull()
    expect(nav.querySelector('a[aria-label^="Admins"]')).toBeNull()
  })

  it('a super admin also sees Admins', async () => {
    renderSite({ roles: ['superAdmin'] })
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    expect(nav.querySelector('a[aria-label^="Admins"]')).not.toBeNull()
  })

  it('a plain admin opening /admins lands on the dashboard', async () => {
    renderSite({ roles: ['admin'], path: '/admins' })
    expect(await screen.findByRole('heading', { name: 'Dashboard', level: 1 })).toBeTruthy()
  })

  it('signed out, any page sends you to sign in', async () => {
    renderSite({ path: '/fares', auth: { status: 'out', me: null } })
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeTruthy()
  })

  it('shows the queue counts on the rail', async () => {
    const { fakeApi } = await import('./render.tsx')
    const api = fakeApi({ stats: async () => ({ needsAction: { driverReviews: 2, discountReviews: 1, openReports: 4, pendingAppeals: 0 }, today: { rides: 0, completed: 0, cancelled: 0, fareTotal: 0 }, now: { driversOnline: 0, activeRides: 0 } }) })
    renderSite({ api })
    expect(await screen.findByRole('link', { name: 'Verifications, 3 waiting' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Reports, 4 waiting' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Appeals' })).toBeTruthy()
  })
})
