// The admin tour's step logic (spec §16), on the step picker shared with the phone. The site goes to each step's
// page itself, so only the step it's on counts; a target that doesn't appear within 2 s is skipped.
import { tourStep } from '@todago/demo'
import type { AdminTourStep } from './script.ts'

export const TOUR_WAIT_MS = 2000
export const OFFERED_KEY = 'todago.tourOffered'

export type AdminStep = { kind: 'show'; index: number } | { kind: 'wait' } | { kind: 'skip' }

export function adminStep(script: AdminTourStep[], at: number, visible: (target: string) => boolean, waitedMs: number): AdminStep {
  const found = tourStep(script.slice(0, at + 1), at, visible)
  if (found) return { kind: 'show', index: found.index }
  return waitedMs >= TOUR_WAIT_MS ? { kind: 'skip' } : { kind: 'wait' }
}

export const tourOffered = () => {
  try {
    return localStorage.getItem(OFFERED_KEY) === '1'
  } catch {
    return true
  }
}
export const markTourOffered = () => {
  try {
    localStorage.setItem(OFFERED_KEY, '1')
  } catch {
    // Private mode: the offer may come back next time, nothing worse.
  }
}
