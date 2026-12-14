import mongoose from 'mongoose'
import { describe, expect, it } from 'vitest'
import { useTestDb } from './helpers/db.ts'

describe('test database', () => {
  useTestDb()
  const Thing = mongoose.model('Thing', new mongoose.Schema({ n: Number }))
  it('stores a document', async () => {
    await Thing.create({ n: 1 })
    expect(await Thing.countDocuments()).toBe(1)
  })
  it('starts each test empty', async () => expect(await Thing.countDocuments()).toBe(0))
})
