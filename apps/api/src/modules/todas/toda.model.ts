// TODAs, their lines (GeoJSON) and membership invites (spec §9, §12).
import mongoose, { type InferSchemaType } from 'mongoose'

type Pt = { type: 'Point'; coordinates: number[] }

const point = () => new mongoose.Schema({ type: { type: String, enum: ['Point'], default: 'Point' }, coordinates: { type: [Number], required: true } }, { _id: false })

const todaSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    terminal: { type: point(), required: true },
    zoneRadiusM: { type: Number, default: 0 },
    barangay: { type: String, default: '' },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
)
todaSchema.index({ terminal: '2dsphere' })

const lineSchema = new mongoose.Schema(
  {
    todaId: { type: mongoose.Schema.Types.ObjectId, ref: 'Toda', required: true, index: true },
    name: { type: String, required: true },
    path: {
      type: new mongoose.Schema({ type: { type: String, enum: ['LineString'], default: 'LineString' }, coordinates: { type: [[Number]], required: true } }, { _id: false }),
      required: true,
    },
    stops: { type: [new mongoose.Schema({ name: { type: String, required: true }, point: { type: point(), required: true } }, { _id: false })], default: [] },
    isMain: { type: Boolean, default: false },
  },
  { timestamps: true },
)

const inviteSchema = new mongoose.Schema(
  {
    todaId: { type: mongoose.Schema.Types.ObjectId, ref: 'Toda', required: true },
    driverAccountId: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true, index: true },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true },
    status: { type: String, enum: ['pending', 'accepted', 'cancelled'], default: 'pending' },
  },
  { timestamps: true },
)

export interface TodaDoc {
  _id: mongoose.Types.ObjectId
  name: string
  terminal: Pt
  zoneRadiusM: number
  barangay: string
  active: boolean
}
export interface LineDoc {
  _id: mongoose.Types.ObjectId
  todaId: mongoose.Types.ObjectId
  name: string
  path: { type: 'LineString'; coordinates: number[][] }
  stops: { name: string; point: Pt }[]
  isMain: boolean
}
export type InviteDoc = InferSchemaType<typeof inviteSchema> & { _id: mongoose.Types.ObjectId; createdAt: Date }
export const Toda = mongoose.model('Toda', todaSchema)
export const TodaLineModel = mongoose.model('TodaLine', lineSchema)
export const Invite = mongoose.model('Invite', inviteSchema)
