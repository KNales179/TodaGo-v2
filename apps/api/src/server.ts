// Starts the API: settings, database, routes (refusing any unruled one), the live connection, then listening.
import http from 'node:http'
import { createApp } from './app.ts'
import { loadConfig } from './config.ts'
import type { AppDeps } from './deps.ts'
import { connectDb } from './lib/db.ts'
import { mailerFor } from './lib/mailer.ts'
import { assertAllRuled } from './lib/rules.ts'
import { expoPush } from './modules/notifications/push.ts'
import { attachRealtime } from './realtime/socket.ts'

export async function start(deps: AppDeps, port = deps.config.port): Promise<http.Server> {
  const { app, registry } = createApp(deps)
  assertAllRuled(app, registry)
  const server = http.createServer(app)
  // Routes read deps.realtime when they run, so attaching after createApp is enough.
  deps.realtime = attachRealtime(server, deps)
  await new Promise<void>((resolve) => server.listen(port, resolve))
  return server
}

if (import.meta.main) {
  const config = loadConfig(process.env)
  await connectDb(config.mongoUri)
  const server = await start({ config, mailer: mailerFor(config), push: expoPush(), now: () => new Date() })
  console.log(`todago-api listening on ${JSON.stringify(server.address())}`)
}
