// The phone tour's state (spec §16): which tour runs, how far it got, and where its targets are on screen.
// Plain TypeScript; the app's instance (tour.ts) keeps "seen" in prefs.
import { tourStep } from '@todago/demo'
import { PHONE_TOURS, type PhoneTourStep } from './scripts.ts'

export type TourName = keyof typeof PHONE_TOURS
export interface Box {
  x: number
  y: number
  w: number
  h: number
}
export interface TourPrefs {
  seen(name: TourName): boolean
  markSeen(name: TourName): void
}
export interface TourView {
  name: TourName
  step: PhoneTourStep
  index: number
  count: number
  box: Box
}

const same = (a: Box | undefined, b: Box) => !!a && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h

export function createTourStore(prefs: TourPrefs, scripts: Record<TourName, PhoneTourStep[]> = PHONE_TOURS) {
  let name: TourName | null = null
  let from = 0
  const boxes = new Map<string, Box>()
  let cached: TourView | null = null
  const listeners = new Set<() => void>()

  /** The step to show: the first one on screen at or after `from`, never past a waiting step not yet shown. */
  const compute = (): TourView | null => {
    if (!name) return null
    const script = scripts[name]
    const wait = script.findIndex((s, i) => i >= from && s.waits)
    const window = wait < 0 ? script : script.slice(0, wait + 1)
    const found = tourStep(window, from, (t) => boxes.has(t))
    if (!found) return null
    const box = boxes.get(found.step.target)!
    const prev = cached
    if (prev && prev.name === name && prev.index === found.index && same(prev.box, box)) return prev
    return { name, step: found.step, index: found.index, count: script.length, box }
  }
  const tell = () => {
    cached = compute()
    listeners.forEach((fn) => fn())
  }

  const store = {
    view: (): TourView | null => cached,
    running: (): TourName | null => name,
    start(n: TourName) {
      name = n
      from = 0
      tell()
    },
    /** Starts the tour unless it was finished or skipped before; true when it started. */
    startIfNew(n: TourName): boolean {
      if (prefs.seen(n)) return false
      store.start(n)
      return true
    },
    /** Ends the tour; `seen` marks it so entering the demo again won't start it. */
    end(seen: boolean) {
      if (name && seen) prefs.markSeen(name)
      name = null
      from = 0
      tell()
    },
    /** Moves past the step on screen; past the last one, the tour ends as seen. */
    next() {
      const v = cached
      if (!name || !v) return
      from = v.index + 1
      if (from >= scripts[name].length) store.end(true)
      else tell()
    },
    /** A target's box on screen, or null when it's gone. */
    register(target: string, box: Box | null) {
      if (box ? same(boxes.get(target), box) : !boxes.has(target)) return
      if (box) boxes.set(target, box)
      else boxes.delete(target)
      if (name) tell()
    },
    subscribe(fn: () => void): () => void {
      listeners.add(fn)
      return () => void listeners.delete(fn)
    },
  }
  return store
}
export type TourStore = ReturnType<typeof createTourStore>

/**
 * True when at least half the box is inside the window. A target scrolled off-screen counts as not showing, so the
 * tour never dims a screen whose highlighted part can't be seen; it shows once the person scrolls to it.
 */
export function onScreen(box: Box, win: { width: number; height: number }): boolean {
  if (box.w <= 0 || box.h <= 0) return false
  const w = Math.min(box.x + box.w, win.width) - Math.max(box.x, 0)
  const h = Math.min(box.y + box.h, win.height) - Math.max(box.y, 0)
  return w > 0 && h > 0 && w * h >= 0.5 * box.w * box.h
}
