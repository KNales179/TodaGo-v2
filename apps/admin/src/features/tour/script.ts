// The admin tour (spec §16): each step opens its page and points at a [data-tour] target there. English only.
export interface AdminTourStep {
  id: string
  target: string
  path: string
  text: string
}

export const ADMIN_TOUR: AdminTourStep[] = [
  { id: 'queues', target: 'queues', path: '/', text: "Needs action lists what's waiting on you: driver checks, discount IDs, reports and appeals. Click one to open its queue." },
  { id: 'live', target: 'live-map', path: '/live', text: 'The live map shows every online driver and every ride in progress. Click a driver to see their trike and seats.' },
  { id: 'driver-review', target: 'review-list', path: '/verifications?tab=drivers', text: "New drivers wait here, oldest first. Open a driver's documents, then approve or reject with a note they'll read." },
  { id: 'discounts', target: 'discount-tab', path: '/verifications?tab=discounts', text: 'Student, senior and PWD discount IDs are checked on this tab, the same way.' },
  { id: 'lines', target: 'toda-lines', path: '/todas', text: 'Pick a TODA to see its lines on the map. Add or edit a line by clicking its path and stops.' },
  { id: 'fares', target: 'fares', path: '/fares', text: 'Fares are versioned. A new version applies to quotes made after you publish it; rides already booked keep their fare.' },
  { id: 'audit', target: 'audit', path: '/audit', text: 'Every staff action is recorded here: who did what, to which account, and when.' },
]
