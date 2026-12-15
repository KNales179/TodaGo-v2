// Seeds the demo world (spec §16): pnpm --filter @todago/api seed
// Reads MONGODB_URI and PACKS_DIR from the environment (or apps/api/.env). Refuses a database that has accounts
// but no demo seed marker, so a real database is never wiped.
import { connectDb, disconnectDb } from '../src/lib/db.ts'
import { seedDemo } from '../src/modules/demo/seed.ts'

const uri = process.env.MONGODB_URI
if (!uri) {
  console.error('Usage: MONGODB_URI=... pnpm --filter @todago/api seed')
  process.exit(1)
}

await connectDb(uri)
try {
  const { logins } = await seedDemo({ now: new Date(), packsDir: process.env.PACKS_DIR?.trim() || '../../packs' })
  console.log('Seeded the demo. Logins:')
  for (const l of logins) console.log(`  ${l.role.padEnd(10)} ${l.email}  ${l.password}`)
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
} finally {
  await disconnectDb()
}
