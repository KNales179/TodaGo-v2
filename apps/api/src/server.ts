// Starts the API: settings, database, routes (refusing any unruled one), the live connection, then listening.
import http from 'node:http'
import { createApp } from './app.ts'
import { loadConfig } from './config.ts'
import type { AppDeps } from './deps.ts'
import { connectDb } from './lib/db.ts'
import { mailerFor } from './lib/mailer.ts'
import { assertAllRuled } from './lib/rules.ts'
import { runSweep } from './lib/sweep.ts'
import { expoPush } from './modules/notifications/push.ts'
import { attachRealtime } from './realtime/socket.ts'

/** Starts the API. `sweepMs` is how often the sweep runs (spec §13: 5 s); 0 turns it off (tests drive it by hand). */
export async function start(deps: AppDeps, port = deps.config.port, opts: { sweepMs?: number } = {}): Promise<http.Server> {
  const { app, registry } = createApp(deps)
  assertAllRuled(app, registry)
  const server = http.createServer(app)
  // Routes read deps.realtime when they run, so attaching after createApp is enough.
  deps.realtime = attachRealtime(server, deps)
  await new Promise<void>((resolve) => server.listen(port, resolve))
  const sweepMs = opts.sweepMs ?? 5000
  if (sweepMs > 0) {
    let running = false
    let stopped = false
    const timer = setInterval(() => {
      if (running) return // a slow sweep is never overlapped by the next tick
      running = true
      runSweep(deps, () => stopped)
        .catch((err) => console.error('sweep failed', err))
        .finally(() => (running = false))
    }, sweepMs)
    timer.unref()
    // A run already under way skips its remaining steps once the server is closed.
    server.on('close', () => {
      stopped = true
      clearInterval(timer)
    })
  }
  return server
}

if (import.meta.main) {
  const config = loadConfig(process.env)
  await connectDb(config.mongoUri)
  const server = await start({ config, mailer: mailerFor(config), push: expoPush(), now: () => new Date() })
  console.log(`todago-api listening on ${JSON.stringify(server.address())}`)
}
