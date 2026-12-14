import { CORE_VERSION } from '@todago/core'
import express from 'express'

/** The Express app without a listening socket, so tests can mount it. */
export function createApp(): express.Express {
  const app = express()
  app.use(express.json())

  // Called by the Render keep-awake pinger and by the apps on open.
  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'todago-api', core: CORE_VERSION })
  })

  app.use((_req, res) => {
    res.status(404).json({ error: 'not_found' })
  })

  return app
}
