// The phone tours (spec §16): scripts whose text and targets exist, and the store that walks them.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PHONE_TOURS } from '../src/features/tour/scripts.ts'
import { createTourStore, onScreen, type TourName } from '../src/features/tour/tour.store.ts'
import { en } from '../src/lib/i18n/en.ts'
import { fil } from '../src/lib/i18n/fil.ts'

const SRC = join(__dirname, '..', 'src')
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : /\.tsx?$/.test(n) ? [join(dir, n)] : []))
const targetsInSource = new Set(files(SRC).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/<TourTarget\b[^>]*?\bid="([^"]+)"/g)].map((m) => m[1]!)))

const prefs = () => {
  const seen = new Set<TourName>()
  return { seen: (n: TourName) => seen.has(n), markSeen: (n: TourName) => void seen.add(n), set: seen }
}
const box = (y: number) => ({ x: 0, y, w: 100, h: 40 })

describe('tour scripts', () => {
  it('cover both sides, each step with text in English and Filipino', () => {
    expect(PHONE_TOURS.passenger.length).toBeGreaterThanOrEqual(7)
    expect(PHONE_TOURS.driver.length).toBeGreaterThanOrEqual(6)
    for (const step of [...PHONE_TOURS.passenger, ...PHONE_TOURS.driver]) {
      expect(Object.keys(en), step.text).toContain(step.text)
      expect(Object.keys(fil), step.text).toContain(step.text)
    }
  })
  it('every target is a TourTarget on some screen', () => {
    for (const step of [...PHONE_TOURS.passenger, ...PHONE_TOURS.driver]) expect([...targetsInSource], step.target).toContain(step.target)
  })
})

describe('the tour store', () => {
  it('shows the first step whose target is on screen, and Next moves past it', () => {
    const p = prefs()
    const s = createTourStore(p)
    const [a, b, c] = PHONE_TOURS.passenger
    s.start('passenger')
    expect(s.view()).toBeNull()
    s.register(b!.target, box(200))
    s.register(a!.target, box(100))
    expect(s.view()).toMatchObject({ name: 'passenger', index: 0, step: a, box: box(100) })
    s.next()
    expect(s.view()).toMatchObject({ index: 1, step: b })
    s.register(b!.target, null)
    expect(s.view()).toBeNull()
    s.register(c!.target, box(300))
    expect(s.view()).toMatchObject({ index: 2, step: c })
  })

  it('a step past the one shown never comes back', () => {
    const s = createTourStore(prefs())
    const [a, b] = PHONE_TOURS.passenger
    s.start('passenger')
    s.register(b!.target, box(200))
    s.next()
    s.register(a!.target, box(100))
    expect(s.view()?.step.target).not.toBe(a!.target)
  })

  it('a waiting step holds back later steps until its target shows', () => {
    const s = createTourStore(prefs())
    const steps = PHONE_TOURS.driver
    const wait = steps.findIndex((x) => x.waits)
    expect(wait).toBeGreaterThan(0)
    s.start('driver')
    for (const x of steps.slice(wait + 1)) s.register(x.target, box(500))
    for (let i = 0; i < wait; i++) {
      s.register(steps[i]!.target, box(i * 50))
      s.next()
    }
    expect(s.view()).toBeNull()
    s.register(steps[wait]!.target, box(400))
    expect(s.view()?.index).toBe(wait)
  })

  it('Skip ends the tour and marks it seen', () => {
    const p = prefs()
    const s = createTourStore(p)
    s.start('driver')
    expect(s.running()).toBe('driver')
    s.end(true)
    expect(s.running()).toBeNull()
    expect(p.set.has('driver')).toBe(true)
  })

  it('passing the last step ends the tour and marks it seen', () => {
    const p = prefs()
    const s = createTourStore(p)
    const steps = PHONE_TOURS.passenger
    s.start('passenger')
    s.register(steps.at(-1)!.target, box(10))
    expect(s.view()?.index).toBe(steps.length - 1)
    s.next()
    expect(s.running()).toBeNull()
    expect(p.set.has('passenger')).toBe(true)
  })

  it('entering the demo starts the tour only when it was not seen before', () => {
    const p = prefs()
    const s = createTourStore(p)
    expect(s.startIfNew('passenger')).toBe(true)
    s.end(true)
    expect(s.startIfNew('passenger')).toBe(false)
    expect(s.running()).toBeNull()
    expect(s.startIfNew('driver')).toBe(true)
    expect(s.running()).toBe('driver')
  })

  it('tells subscribers when anything changes', () => {
    const s = createTourStore(prefs())
    let n = 0
    s.subscribe(() => n++)
    s.start('passenger')
    s.register(PHONE_TOURS.passenger[0]!.target, box(1))
    s.register(PHONE_TOURS.passenger[0]!.target, box(1)) // same box: no change
    expect(n).toBe(2)
  })
})

describe('onScreen', () => {
  const win = { width: 400, height: 800 }
  it('counts a box that is (mostly) inside the window', () => {
    expect(onScreen({ x: 10, y: 100, w: 300, h: 50 }, win)).toBe(true)
    expect(onScreen({ x: 10, y: 770, w: 300, h: 50 }, win)).toBe(true) // 30 of 50 showing
  })
  it('does not count a box scrolled below or above the window, or barely peeking in', () => {
    expect(onScreen({ x: 10, y: 900, w: 300, h: 50 }, win)).toBe(false)
    expect(onScreen({ x: 10, y: -200, w: 300, h: 50 }, win)).toBe(false)
    expect(onScreen({ x: 10, y: 790, w: 300, h: 50 }, win)).toBe(false) // 10 of 50 showing
  })
})
