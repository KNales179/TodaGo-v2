// The frame around every page: the left rail with queue counts, the signed-in admin, theme, the tour and sign out.
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { NavLink, Outlet } from 'react-router'
import { Logo } from '../components/Logo.tsx'
import { focusRing } from '../components/ui.tsx'
import { AdminTour, TourButton, TourOffer } from '../features/tour/TourOverlay.tsx'
import { isSuper } from '../lib/auth.logic.ts'
import { applyThemePref, loadThemePref, resolveMode, systemDark, type ThemePref } from '../lib/theme.ts'
import { useApi, useAuth } from './context.tsx'

interface NavItem {
  to: string
  label: string
  count?: (s: NonNullable<ReturnType<typeof useStats>['data']>) => number
  superOnly?: boolean
}

export const NAV: NavItem[] = [
  { to: '/', label: 'Dashboard' },
  { to: '/live', label: 'Live map' },
  { to: '/verifications', label: 'Verifications', count: (s) => s.needsAction.driverReviews + s.needsAction.discountReviews },
  { to: '/accounts', label: 'Accounts' },
  { to: '/appeals', label: 'Appeals', count: (s) => s.needsAction.pendingAppeals },
  { to: '/reports', label: 'Reports', count: (s) => s.needsAction.openReports },
  { to: '/todas', label: 'TODAs' },
  { to: '/schedule', label: 'Schedule' },
  { to: '/fares', label: 'Fares' },
  { to: '/rides', label: 'Rides' },
  { to: '/audit', label: 'Audit log' },
  { to: '/admins', label: 'Admins', superOnly: true },
]

/** Dashboard counts, shared by the rail and the dashboard; refreshed every 30 s. */
export function useStats() {
  const api = useApi()
  return useQuery({ queryKey: ['stats'], queryFn: () => api.stats(), refetchInterval: 30_000 })
}

export function Shell() {
  const { me, signOut, offline } = useAuth()
  const stats = useStats()
  const [pref, setPref] = useState<ThemePref>(loadThemePref())
  const roles = me?.account.roles ?? []
  const items = NAV.filter((n) => !n.superOnly || isSuper(roles))

  return (
    <AdminTour>
    <div className="flex min-h-screen bg-bg font-body text-ink">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-line bg-surface">
        <div className="flex items-center gap-2 px-5 py-5">
          <Logo size={28} mode={resolveMode(pref, systemDark())} />
          <span className="font-display text-section font-extrabold text-primary">TODA-GO</span>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-3">
          <ul className="flex flex-col gap-0.5">
            {items.map((n) => {
              const count = n.count && stats.data ? n.count(stats.data) : 0
              return (
                <li key={n.to}>
                  <NavLink
                    to={n.to}
                    end={n.to === '/'}
                    aria-label={count ? `${n.label}, ${count} waiting` : n.label}
                    className={({ isActive }) =>
                      `flex items-center justify-between rounded-lg px-3 py-2 text-body ${isActive ? 'bg-primary text-onPrimary' : 'text-ink hover:bg-line/60'} ${focusRing}`
                    }
                  >
                    <span>{n.label}</span>
                    {count ? <span className="rounded-full bg-accent px-2 text-caption font-semibold text-bg">{count}</span> : null}
                  </NavLink>
                </li>
              )
            })}
          </ul>
        </nav>
        <div className="flex flex-col gap-3 border-t border-line p-4">
          <div className="min-w-0">
            <p className="truncate text-caption font-semibold text-ink">{me?.account.displayName ?? me?.account.email}</p>
            <p className="truncate text-caption text-muted">{isSuper(roles) ? 'Super admin' : 'Admin'}</p>
          </div>
          <label className="flex items-center justify-between gap-2 text-caption text-muted">
            Theme
            <select
              value={pref}
              onChange={(e) => {
                const v = e.target.value as ThemePref
                applyThemePref(v)
                setPref(v)
              }}
              className={`rounded-md border border-line bg-bg px-2 py-1 text-caption text-ink ${focusRing}`}
            >
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <TourButton className={`rounded-lg border border-line px-3 py-2 text-caption font-semibold text-ink hover:bg-line/60 ${focusRing}`} />
          <button type="button" onClick={() => void signOut()} className={`rounded-lg border border-line px-3 py-2 text-caption font-semibold text-ink hover:bg-line/60 ${focusRing}`}>
            Sign out
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        {offline ? (
          <p role="status" className="border-b border-gold/50 bg-gold/20 px-8 py-2 text-caption text-ink">
            The server isn't answering yet. Pages will load once it wakes up.
          </p>
        ) : null}
        <div className="mx-auto max-w-6xl px-8 py-8">
          <TourOffer />
          <Outlet />
        </div>
      </main>
    </div>
    </AdminTour>
  )
}
