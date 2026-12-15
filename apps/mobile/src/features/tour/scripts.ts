// The phone tours (spec §16). Each step points at a TourTarget by id; text is in en.ts and fil.ts.
// A step with `waits` holds back the steps after it until its own target has shown: the driver's offer comes a
// few seconds after going online, while the walk-in button and the tab bar are on screen from the start.
import type { MsgKey } from '../../lib/i18n/en.ts'

export interface PhoneTourStep {
  id: string
  target: string
  text: MsgKey
  waits?: boolean
}

export const PHONE_TOURS: Record<'passenger' | 'driver', PhoneTourStep[]> = {
  passenger: [
    { id: 'where-to', target: 'where-to', text: 'tour.p.whereTo' },
    { id: 'ride-types', target: 'ride-types', text: 'tour.p.types' },
    { id: 'fare', target: 'fare', text: 'tour.p.fare' },
    { id: 'payment', target: 'payment', text: 'tour.p.payment' },
    { id: 'book', target: 'book', text: 'tour.p.book' },
    { id: 'ride-steps', target: 'ride-steps', text: 'tour.p.steps' },
    { id: 'driver-card', target: 'driver-card', text: 'tour.p.driver' },
    { id: 'pay', target: 'pay', text: 'tour.p.pay' },
  ],
  driver: [
    { id: 'online', target: 'driver-toggle', text: 'tour.d.online' },
    { id: 'zone', target: 'driver-zone', text: 'tour.d.zone' },
    { id: 'offer', target: 'offer', text: 'tour.d.offer', waits: true },
    { id: 'action', target: 'ride-action', text: 'tour.d.action' },
    { id: 'stops', target: 'stops', text: 'tour.d.stops' },
    { id: 'walkin', target: 'walkin', text: 'tour.d.walkin' },
    { id: 'earnings', target: 'earnings-tab', text: 'tour.d.earnings' },
  ],
}
