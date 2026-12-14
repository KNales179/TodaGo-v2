// Starts the API: settings, database, routes (refusing any unruled one), then listening.
import http from 'node:http'
import { createApp } from './app.ts'
import { loadConfig } from './config.ts'
import type { AppDeps } from './deps.ts'
import { connectDb } from './lib/db.ts'
import { mailerFor } from './lib/mailer.ts'
import { assertAllRuled } from './lib/rules.ts'

export async function start(deps: AppDeps, port = deps.config.port): Promise<http.Server> {
  const { app, registry } = createApp(deps)
  assertAllRuled(app, registry)
  const server = http.createServer(app)
  await new Promise<void>((resolve) => server.listen(port, resolve))
  return server
}

if (import.meta.main) {
  const config = loadConfig(process.env)
  await connectDb(config.mongoUri)
  const server = await start({ config, mailer: mailerFor(config), now: () => new Date() })
  console.log(`todago-api listening on ${JSON.stringify(server.address())}`)
}
