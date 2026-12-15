// Every page of the staff site (spec §15). Pages need a signed-in admin; Admins needs a super admin.
import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { Spinner } from '../components/ui.tsx'
import { isSuper } from '../lib/auth.logic.ts'
import { Accounts } from '../pages/Accounts.tsx'
import { Admins } from '../pages/Admins.tsx'
import { Appeals } from '../pages/Appeals.tsx'
import { Audit } from '../pages/Audit.tsx'
import { Dashboard } from '../pages/Dashboard.tsx'
import { Fares } from '../pages/Fares.tsx'
import { Login } from '../pages/Login.tsx'
import { Reports } from '../pages/Reports.tsx'
import { Rides } from '../pages/Rides.tsx'
import { Schedule } from '../pages/Schedule.tsx'
import { Verifications } from '../pages/Verifications.tsx'
import { useAuth } from './context.tsx'
import { Shell } from './Shell.tsx'

// Map pages carry MapLibre (most of the bundle), so they load when opened.
const LiveMap = lazy(() => import('../pages/LiveMap.tsx').then((m) => ({ default: m.LiveMap })))
const Todas = lazy(() => import('../pages/Todas.tsx').then((m) => ({ default: m.Todas })))

const loading = <Spinner label="Loading…" />
const later = (el: ReactNode) => <Suspense fallback={loading}>{el}</Suspense>

function RequireStaff({ children }: { children: ReactNode }) {
  const { status } = useAuth()
  const at = useLocation()
  if (status === 'loading')
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg">
        <Spinner label="Signing you in…" />
      </div>
    )
  if (status === 'out') return <Navigate to="/login" replace state={{ from: at.pathname }} />
  return <>{children}</>
}

function RequireSuper({ children }: { children: ReactNode }) {
  const { me } = useAuth()
  return me && isSuper(me.account.roles) ? <>{children}</> : <Navigate to="/" replace />
}

export function SiteRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        element={
          <RequireStaff>
            <Shell />
          </RequireStaff>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="live" element={later(<LiveMap />)} />
        <Route path="verifications" element={<Verifications />} />
        <Route path="accounts" element={<Accounts />} />
        <Route path="appeals" element={<Appeals />} />
        <Route path="reports" element={<Reports />} />
        <Route path="todas" element={later(<Todas />)} />
        <Route path="schedule" element={<Schedule />} />
        <Route path="fares" element={<Fares />} />
        <Route path="rides" element={<Rides />} />
        <Route path="audit" element={<Audit />} />
        <Route
          path="admins"
          element={
            <RequireSuper>
              <Admins />
            </RequireSuper>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
