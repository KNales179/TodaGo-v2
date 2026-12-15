// The demo seed marker (spec §16): present only in a database the demo seeded, so a real one is never wiped.
import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  seededAt: { type: Date, required: true },
  /** The Lucena date whose 03:00 reset this seed counts as (see reset.ts). */
  resetDay: { type: String, required: true },
})
export const DemoMeta = mongoose.model('DemoMeta', schema)
