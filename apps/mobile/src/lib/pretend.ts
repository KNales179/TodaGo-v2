// The pretend position in the app (spec §16): which kind of demo is on, and the point to use for it.
import { pointInBoundary, type LngLat } from '@todago/core'
import { useQuery } from '@tanstack/react-query'
import type { MeOut } from '@todago/contracts'
import { api, keys } from './app.ts'
import { useDemo } from './demo/mode.ts'
import { useTown } from './pack/town-store.ts'
import { pretendPoint } from './pretend.logic.ts'

/** 'phone' in the phone demo, 'server' when signed in to a demo account on the server, else null. */
export function useDemoKind(): 'phone' | 'server' | null {
  const phone = useDemo()
  // Reads whatever /v1/me the app already has; never fetches it on its own.
  const me = useQuery<MeOut>({ queryKey: keys.me, queryFn: api.me, enabled: false })
  if (phone) return 'phone'
  return me.data?.account.demo ? 'server' : null
}

/** Turns a real position into the one to use, given the demo's own spot. */
export function usePretend(fallback: LngLat): (real: LngLat | null) => LngLat | null {
  const demo = useDemoKind()
  const town = useTown()
  return (real) => pretendPoint({ real, demo, fallback, inLucena: (p) => !!town && pointInBoundary(town.pack.rings, p[0], p[1]) })
}
