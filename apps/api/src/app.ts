import { CORE_VERSION } from '@todago/core'
import express from 'express'
import type { AppDeps } from './deps.ts'
import { cors } from './lib/cors.ts'
import { errorHandler } from './lib/errors.ts'
import { Registry } from './lib/rules.ts'
import { meRoutes } from './modules/accounts/me.routes.ts'
import { reviewRoutes } from './modules/accounts/review.routes.ts'
import { authRoutes } from './modules/auth/auth.routes.ts'
import { adminBookingRoutes } from './modules/bookings/admin-bookings.routes.ts'
import { bookingRoutes } from './modules/bookings/bookings.routes.ts'
import { dispatchRoutes } from './modules/dispatch/dispatch.routes.ts'
import { stopRoutes } from './modules/drivers/stops.routes.ts'
import { paymentRoutes } from './modules/payments/payments.routes.ts'
import { walkInRoutes } from './modules/walkins/walkins.routes.ts'
import { chatRoutes } from './modules/chat/chat.routes.ts'
import { appealRoutes } from './modules/moderation/appeals.routes.ts'
import { ratingRoutes } from './modules/moderation/ratings.routes.ts'
import { reportRoutes } from './modules/moderation/reports.routes.ts'
import './modules/accounts/discount-expiry.ts'
import { uploadRoutes } from './modules/uploads/uploads.routes.ts'
import { driverRoutes } from './modules/drivers/drivers.routes.ts'
import { fareRoutes } from './modules/fares/fares.routes.ts'
import { mountPacks, syncRoutes } from './modules/sync/sync.routes.ts'
import { notificationRoutes } from './modules/notifications/notifications.routes.ts'
import { quoteRoutes } from './modules/quotes/quotes.routes.ts'
import { scheduleRoutes } from './modules/schedule/schedule.routes.ts'
import { todaRoutes } from './modules/todas/todas.routes.ts'
import { adminLogin, mfaRoutes } from './modules/auth/mfa.routes.ts'
import { adminRoutes } from './modules/admin/admin.routes.ts'
import { demoRoutes } from './modules/demo/demo.routes.ts'
import './modules/demo/steps.ts'

/** Every feature module adds its routes here. */
function addModules(registry: Registry, deps: AppDeps): void {
  registry.add({
    method: 'get',
    path: '/health',
    rule: 'public',
    // Called by the Render keep-awake pinger and by the apps on open.
    handler: () => ({ ok: true, service: 'todago-api', core: CORE_VERSION }),
  })
  authRoutes(registry, deps, adminLogin(deps))
  mfaRoutes(registry, deps)
  meRoutes(registry, deps)
  reviewRoutes(registry, deps)
  adminRoutes(registry, deps)
  todaRoutes(registry, deps)
  fareRoutes(registry, deps)
  scheduleRoutes(registry, deps)
  notificationRoutes(registry, deps)
  quoteRoutes(registry, deps)
  driverRoutes(registry, deps)
  bookingRoutes(registry, deps)
  adminBookingRoutes(registry, deps)
  dispatchRoutes(registry, deps)
  stopRoutes(registry, deps)
  paymentRoutes(registry, deps)
  walkInRoutes(registry, deps)
  chatRoutes(registry, deps)
  reportRoutes(registry, deps)
  appealRoutes(registry, deps)
  ratingRoutes(registry, deps)
  uploadRoutes(registry, deps)
  syncRoutes(registry, deps)
  demoRoutes(registry, deps)
}

/** The Express app without a listening socket, so tests can mount it. `extra` adds test-only routes. */
export function createApp(deps: AppDeps, extra?: (registry: Registry) => void): { app: express.Express; registry: Registry } {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 1) // Render sits behind one proxy; rate limits key on the real client IP.
  app.use(cors(deps.config.corsOrigins))
  app.use(express.json({ limit: '1mb' }))
  mountPacks(app, deps)

  const registry = new Registry()
  addModules(registry, deps)
  extra?.(registry)
  registry.mount(app, deps)

  app.use((_req, res) => {
    res.status(404).json({ error: 'not_found' })
  })
  app.use(errorHandler)
  return { app, registry }
}
