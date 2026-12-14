import type { BookingOut } from '@todago/contracts'
import { describe, expect, it } from 'vitest'
import { CHAT_GRACE_MS, rideView } from '../src/features/ride/ride.logic.ts'

const NOW = Date.parse('2026-12-14T08:00:00Z')
const ride = (status: BookingOut['status'], allowed: string[], extra: Partial<BookingOut> = {}) =>
  ({
    id: 'b1',
    status,
    allowed,
    driver: status === 'requested' ? null : { id: 'd', name: 'Mario', phone: '+639171234567', plate: 'ABC 123', trikeColor: 'yellow', rating: 4.8 },
    passenger: { name: 'Ana', phone: '+639170000000' },
    payment: { method: 'cash', gcashNumber: null, claimedAt: null, confirmedAt: null },
    finishedAt: null,
    ...extra,
  }) as unknown as BookingOut

describe('rideView for the passenger', () => {
  it('walks the five steps with one title each', () => {
    expect(rideView(ride('requested', ['cancel']), 'passenger', NOW)).toMatchObject({ step: 0, titleKey: 'ride.requested', canCancel: true, canChat: false, primary: null })
    expect(rideView(ride('assigned', ['cancel']), 'passenger', NOW)).toMatchObject({ step: 1, titleKey: 'ride.assigned', canCancel: true, canChat: true })
    expect(rideView(ride('arrived', ['cancel']), 'passenger', NOW)).toMatchObject({ step: 2, titleKey: 'ride.arrived' })
    expect(rideView(ride('on_trip', []), 'passenger', NOW)).toMatchObject({ step: 3, titleKey: 'ride.on_trip', canCancel: false, canChat: true })
    expect(rideView(ride('awaiting_payment', []), 'passenger', NOW)).toMatchObject({ step: 4, titleKey: 'ride.awaiting_payment' })
    expect(rideView(ride('completed', [], { finishedAt: '2026-12-14T07:59:00Z' }), 'passenger', NOW)).toMatchObject({ step: 4, titleKey: 'ride.completed', primary: 'rate' })
  })

  it("asks a GCash rider for \"I've paid\" until they claim it; cash riders just wait", () => {
    const gcash = { method: 'gcash' as const, gcashNumber: '+639175554321', claimedAt: null, confirmedAt: null }
    expect(rideView(ride('awaiting_payment', [], { payment: gcash }), 'passenger', NOW).primary).toBe('paid')
    expect(rideView(ride('awaiting_payment', [], { payment: { ...gcash, claimedAt: '2026-12-14T07:59:30Z' } }), 'passenger', NOW).primary).toBeNull()
    expect(rideView(ride('awaiting_payment', []), 'passenger', NOW).primary).toBeNull()
  })

  it('cancelled and expired rides are final: no stepper step, no chat once the grace is over', () => {
    const v = rideView(ride('expired', [], { driver: null }), 'passenger', NOW)
    expect(v).toMatchObject({ step: null, titleKey: 'ride.expired', canCancel: false, canChat: false, primary: null })
    const c = rideView(ride('cancelled', [], { finishedAt: new Date(NOW - CHAT_GRACE_MS - 1).toISOString() }), 'passenger', NOW)
    expect(c).toMatchObject({ step: null, titleKey: 'ride.cancelled', canChat: false })
    const recent = rideView(ride('cancelled', [], { finishedAt: new Date(NOW - 1000).toISOString() }), 'passenger', NOW)
    expect(recent.canChat).toBe(true)
  })
})

describe('rideView for the driver', () => {
  it('gives the one next action from what the server allows', () => {
    expect(rideView(ride('assigned', ['arrive', 'cancel']), 'driver', NOW)).toMatchObject({ titleKey: 'ride.d.assigned', primary: 'arrive', canCancel: true })
    expect(rideView(ride('arrived', ['board', 'cancel']), 'driver', NOW)).toMatchObject({ titleKey: 'ride.d.arrived', primary: 'board' })
    expect(rideView(ride('on_trip', ['drop_off']), 'driver', NOW)).toMatchObject({ titleKey: 'ride.d.on_trip', primary: 'drop_off', canCancel: false })
    expect(rideView(ride('awaiting_payment', ['confirm_paid']), 'driver', NOW)).toMatchObject({ titleKey: 'ride.d.awaiting_payment', primary: 'confirm_paid' })
    expect(rideView(ride('completed', []), 'driver', NOW)).toMatchObject({ titleKey: 'ride.d.completed', primary: null })
  })
})
