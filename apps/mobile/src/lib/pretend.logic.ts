// The pretend position (spec §16): demo people are always somewhere in Lucena, wherever the phone really is.
import type { LngLat } from '@todago/core'

/**
 * Where to say the person is. Outside the demo, the real point. In the phone demo, always the fallback (the demo's
 * own spot). Signed in to a demo account on the server, the real point when it's in Lucena, else the fallback.
 */
export function pretendPoint(o: { real: LngLat | null; inLucena: (p: LngLat) => boolean; demo: 'phone' | 'server' | null; fallback: LngLat }): LngLat | null {
  if (o.demo === null) return o.real
  if (o.demo === 'phone') return o.fallback
  return o.real && o.inLucena(o.real) ? o.real : o.fallback
}
