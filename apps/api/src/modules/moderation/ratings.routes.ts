// POST /v1/bookings/:id/rating (spec §13): the passenger of a completed ride rates the driver once.
import { RatingBody } from '@todago/contracts'
import mongoose from 'mongoose'
import type { AppDeps } from '../../deps.ts'
import { fail } from '../../lib/errors.ts'
import type { Registry } from '../../lib/rules.ts'
import { DriverProfile } from '../accounts/profiles.model.ts'
import { loadOwned } from '../bookings/transition.ts'

const schema = new mongoose.Schema({
  bookingId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
  passengerId: { type: mongoose.Schema.Types.ObjectId, required: true },
  driverId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  stars: { type: Number, required: true },
  comment: { type: String, default: null },
  at: { type: Date, required: true },
})
export const RideRating = mongoose.model('RideRating', schema)

export function ratingRoutes(r: Registry, deps: AppDeps): void {
  r.add({
    method: 'post',
    path: '/v1/bookings/:id/rating',
    rule: ['passenger'],
    status: 201,
    body: RatingBody,
    handler: async ({ account, params, body }) => {
      const b = await loadOwned(params.id!, { kind: 'passenger', id: account!.id })
      if (b.status !== 'completed' || !b.driverId) fail(409, 'not_allowed')
      try {
        await RideRating.create({ bookingId: b._id, passengerId: account!.id, driverId: b.driverId, stars: body.stars, comment: body.comment ?? null, at: deps.now() })
      } catch (err) {
        if ((err as { code?: number }).code === 11000) fail(409, 'already_rated')
        throw err
      }
      await DriverProfile.updateOne({ accountId: b.driverId }, { $inc: { 'rating.sum': body.stars, 'rating.count': 1 } })
      return { ok: true }
    },
  })
}
