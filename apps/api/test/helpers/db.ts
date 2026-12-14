import { MongoMemoryServer } from 'mongodb-memory-server'
import mongoose from 'mongoose'
import { afterAll, beforeAll, beforeEach } from 'vitest'

/** One in-memory MongoDB per test file; every collection is emptied before each test. */
export function useTestDb(): void {
  let server: MongoMemoryServer
  beforeAll(async () => {
    server = await MongoMemoryServer.create()
    await mongoose.connect(server.getUri())
    await Promise.all(Object.values(mongoose.models).map((m) => m.init()))
  })
  beforeEach(async () => {
    const db = mongoose.connection.db
    if (!db) return
    for (const c of await db.collections()) await c.deleteMany({})
  })
  afterAll(async () => {
    await mongoose.disconnect()
    await server?.stop()
  })
}
