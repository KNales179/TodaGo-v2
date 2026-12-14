// Creates the first super admin: pnpm --filter @todago/api create:superadmin <email> <password>
// Reads MONGODB_URI from the environment (or apps/api/.env via node --env-file).
import { connectDb, disconnectDb } from '../src/lib/db.ts'
import { createSuperAdmin } from '../src/modules/accounts/admins.service.ts'

const [email, password] = process.argv.slice(2)
const uri = process.env.MONGODB_URI
if (!email || !password || !uri) {
  console.error('Usage: MONGODB_URI=... pnpm --filter @todago/api create:superadmin <email> <password>')
  process.exit(1)
}
if (password.length < 8) {
  console.error('The password needs at least 8 characters.')
  process.exit(1)
}

await connectDb(uri)
try {
  const account = await createSuperAdmin(email, password)
  console.log(`Created super admin ${account.email}. Sign in to the admin site to set up the authenticator app.`)
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
} finally {
  await disconnectDb()
}
