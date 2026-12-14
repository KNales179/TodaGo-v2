// Versioned fare rules (spec §12). Old versions are kept for history; version 1 is seeded from core's defaults.
import { DEFAULT_FARE_CONFIG, type FareConfig } from '@todago/core'
import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  version: { type: Number, required: true, unique: true },
  regular: { type: mongoose.Schema.Types.Mixed, required: true },
  special: { type: mongoose.Schema.Types.Mixed, required: true },
  discounts: { type: mongoose.Schema.Types.Mixed, required: true },
  effectiveFrom: { type: Date, required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', default: null },
})
export const FareVersion = mongoose.model('FareVersion', schema)

export interface FareVersionOut {
  version: number
  config: FareConfig
  effectiveFrom: string
  createdBy: string | null
}

type Row = { version: number; regular: unknown; special: unknown; discounts: unknown; effectiveFrom: Date; createdBy?: unknown }

export const toFareOut = (r: Row): FareVersionOut => ({
  version: r.version,
  config: { regular: r.regular, special: r.special, discounts: r.discounts } as FareConfig,
  effectiveFrom: r.effectiveFrom.toISOString(),
  createdBy: r.createdBy ? String(r.createdBy) : null,
})

const isDuplicate = (err: unknown) => (err as { code?: number })?.code === 11000

/** The newest version, seeding version 1 when there is none. Safe when two requests seed at once. */
export async function currentFares(now: Date): Promise<FareVersionOut> {
  const latest = await FareVersion.findOne().sort({ version: -1 }).lean<Row>()
  if (latest) return toFareOut(latest)
  try {
    await FareVersion.create({ version: 1, ...DEFAULT_FARE_CONFIG, effectiveFrom: now })
  } catch (err) {
    if (!isDuplicate(err)) throw err
  }
  return toFareOut((await FareVersion.findOne({ version: 1 }).lean<Row>())!)
}

/** Saves a new version one above the newest; retries if another admin saved at the same moment. */
export async function addFares(now: Date, createdBy: string, config: FareConfig): Promise<FareVersionOut> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { version } = await currentFares(now)
    try {
      const doc = await FareVersion.create({ version: version + 1, ...config, effectiveFrom: now, createdBy })
      return toFareOut(doc.toObject() as Row)
    } catch (err) {
      if (!isDuplicate(err)) throw err
    }
  }
  throw new Error('fare version kept colliding')
}

export async function allFares(): Promise<FareVersionOut[]> {
  return (await FareVersion.find().sort({ version: -1 }).lean<Row[]>()).map(toFareOut)
}
