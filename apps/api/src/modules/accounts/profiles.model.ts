// Role-specific details, linked to the Account by id (spec §9, §12).
import mongoose, { type InferSchemaType } from 'mongoose'

const passengerSchema = new mongoose.Schema(
  {
    accountId: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true, unique: true },
    name: { type: String, required: true },
    phone: { type: String, required: true },
    emergencyContact: { type: new mongoose.Schema({ name: String, phone: String }, { _id: false }), default: null },
    discount: {
      type: new mongoose.Schema(
        {
          kind: { type: String, enum: ['senior', 'pwd', 'student', null], default: null },
          status: { type: String, enum: ['none', 'pending', 'approved', 'rejected'], default: 'none' },
          validUntil: { type: Date, default: null },
        },
        { _id: false },
      ),
      default: () => ({}),
    },
  },
  { timestamps: true },
)

const driverSchema = new mongoose.Schema(
  {
    accountId: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true, unique: true },
    name: { type: String, required: true },
    phone: { type: String, required: true },
    licenseNo: { type: String, required: true },
    plate: { type: String, required: true },
    trikeColor: { type: String, required: true },
    capacity: { type: Number, enum: [4, 6], required: true },
    todaId: { type: mongoose.Schema.Types.ObjectId, ref: 'Toda', default: null },
    isPresident: { type: Boolean, default: false },
    verification: {
      type: new mongoose.Schema(
        {
          status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
          reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', default: null },
          note: { type: String, default: null },
        },
        { _id: false },
      ),
      default: () => ({}),
    },
    /** Passenger ratings: shown as sum / count (spec §13), changed with one $inc. */
    rating: { type: new mongoose.Schema({ sum: { type: Number, default: 0 }, count: { type: Number, default: 0 } }, { _id: false }), default: () => ({}) },
    payout: {
      type: new mongoose.Schema({ gcashNumber: { type: String, default: null }, pendingGcash: { type: String, default: null } }, { _id: false }),
      default: () => ({}),
    },
  },
  { timestamps: true },
)

export type PassengerDoc = InferSchemaType<typeof passengerSchema> & { _id: mongoose.Types.ObjectId }
export type DriverDoc = InferSchemaType<typeof driverSchema> & { _id: mongoose.Types.ObjectId }
export const PassengerProfile = mongoose.model('PassengerProfile', passengerSchema)
export const DriverProfile = mongoose.model('DriverProfile', driverSchema)
