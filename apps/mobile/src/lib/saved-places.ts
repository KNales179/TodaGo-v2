// Home, school and work (spec §14), kept on the phone.
import type { LngLat } from '@todago/core'

export type SavedKind = 'home' | 'school' | 'work'
export interface SavedPlace {
  kind: SavedKind
  label: string
  point: LngLat
}

/** Saving a kind again replaces the old one. */
export function savePlace(list: SavedPlace[], p: SavedPlace): SavedPlace[] {
  return [...list.filter((x) => x.kind !== p.kind), p]
}
