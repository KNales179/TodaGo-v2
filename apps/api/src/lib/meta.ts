// Small named counters, such as the TODA pack version the app checks on every open.
import mongoose from 'mongoose'

const schema = new mongoose.Schema({ key: { type: String, required: true, unique: true }, value: { type: Number, default: 0 } })
const Meta = mongoose.model('Meta', schema)

export async function bump(key: string): Promise<number> {
  const doc = await Meta.findOneAndUpdate({ key }, { $inc: { value: 1 } }, { upsert: true, new: true })
  return doc.value
}

export async function getMeta(key: string): Promise<number> {
  return (await Meta.findOne({ key }).lean())?.value ?? 0
}

/** The counter plus its record's id: changes whenever the value does, and also when the record is recreated. */
export async function metaStamp(key: string): Promise<string> {
  const doc = await Meta.findOne({ key }).lean()
  return doc ? `${String(doc._id)}:${doc.value}` : 'none'
}
