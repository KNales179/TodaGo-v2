// The one trike colour-day schedule (spec §13), key `global`.
import type { Schedule } from '@todago/core'
import mongoose from 'mongoose'

const schema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    days: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
)
export const ScheduleConfig = mongoose.model('ScheduleConfig', schema)

/** The saved schedule, or null when an admin never saved one (null allows every driver). */
export async function currentSchedule(): Promise<Schedule | null> {
  const doc = await ScheduleConfig.findOne({ key: 'global' }).lean<{ days: Schedule['days'] }>()
  return doc ? { days: doc.days } : null
}

export async function saveSchedule(schedule: Schedule): Promise<void> {
  await ScheduleConfig.updateOne({ key: 'global' }, { days: schedule.days }, { upsert: true })
}
