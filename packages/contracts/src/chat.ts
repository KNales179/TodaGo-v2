// Ride chat between a passenger and their driver (spec §13).
import { z } from 'zod'

export const MessageBody = z.object({ text: z.string().trim().min(1, 'Write something').max(1000) })

export interface MessageOut {
  id: string
  bookingId: string
  from: 'passenger' | 'driver'
  text: string
  at: string
}
