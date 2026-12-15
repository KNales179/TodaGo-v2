// Time for the phone demo (spec §16): real timers in the app, a hand-moved clock in tests. Stopping cancels
// every timer at once, so nothing fires after the demo is left.
export interface Scheduler {
  now(): number
  /** Runs `fn` once after `ms`; the returned function cancels it. */
  after(ms: number, fn: () => void): () => void
  /** Runs `fn` every `ms`; the returned function cancels it. */
  every(ms: number, fn: () => void): () => void
  stopAll(): void
}

export function realScheduler(): Scheduler {
  const live = new Set<() => void>()
  const track = (cancel: () => void) => {
    live.add(cancel)
    return () => {
      cancel()
      live.delete(cancel)
    }
  }
  return {
    now: () => Date.now(),
    after(ms, fn) {
      let cancel = () => {}
      const id = setTimeout(() => {
        live.delete(cancel)
        fn()
      }, ms)
      cancel = () => clearTimeout(id)
      return track(cancel)
    },
    every(ms, fn) {
      const id = setInterval(fn, ms)
      return track(() => clearInterval(id))
    },
    stopAll() {
      for (const cancel of live) cancel()
      live.clear()
    },
  }
}

export interface ManualScheduler extends Scheduler {
  /** Moves the clock forward, running every timer that falls due, in time order. */
  advance(ms: number): void
}

export function manualScheduler(start: number): ManualScheduler {
  let t = start
  let seq = 0
  const timers = new Map<number, { at: number; every: number | null; fn: () => void }>()
  const add = (at: number, every: number | null, fn: () => void) => {
    const id = ++seq
    timers.set(id, { at, every, fn })
    return () => void timers.delete(id)
  }
  return {
    now: () => t,
    after: (ms, fn) => add(t + ms, null, fn),
    every: (ms, fn) => add(t + ms, ms, fn),
    stopAll: () => timers.clear(),
    advance(ms) {
      const end = t + ms
      for (;;) {
        let next: [number, { at: number; every: number | null; fn: () => void }] | null = null
        for (const e of timers) if (e[1].at <= end && (!next || e[1].at < next[1].at || (e[1].at === next[1].at && e[0] < next[0]))) next = e
        if (!next) break
        const [id, timer] = next
        t = timer.at
        if (timer.every) timer.at += timer.every
        else timers.delete(id)
        timer.fn()
      }
      t = end
    },
  }
}
