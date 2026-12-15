// The admin tour on screen (spec §16): opens each step's page, waits up to 2 s for its [data-tour] target, rings
// it with the rest of the page dimmed, and shows the text with Next and Skip.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Button } from '../../components/ui.tsx'
import { ADMIN_TOUR } from './script.ts'
import { adminStep, markTourOffered, tourOffered } from './tour.logic.ts'

const POLL_MS = 100
const RING = 6

interface TourCtx {
  start: () => void
}
const Ctx = createContext<TourCtx>({ start: () => {} })
export const useAdminTour = () => useContext(Ctx)

const find = (target: string) => document.querySelector<HTMLElement>(`[data-tour="${target}"]`)

export function AdminTour({ children }: { children: ReactNode }) {
  const nav = useNavigate()
  const loc = useLocation()
  const [at, setAt] = useState<number | null>(null)
  const [shown, setShown] = useState<{ index: number; rect: DOMRect } | null>(null)

  const go = useCallback((i: number | null) => {
    setShown(null)
    setAt(i !== null && i < ADMIN_TOUR.length ? i : null)
  }, [])

  // Open the step's page.
  useEffect(() => {
    if (at === null) return
    const step = ADMIN_TOUR[at]!
    if (`${loc.pathname}${loc.search}` !== step.path) nav(step.path)
    // Only on a new step: following a link mid-step shouldn't drag the admin back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at])

  // Wait for its target, show it (and keep the ring on it as the page moves), or skip it after 2 s.
  useEffect(() => {
    if (at === null) return
    const began = Date.now()
    let scrolled = false
    const tick = () => {
      const r = adminStep(ADMIN_TOUR, at, (t) => !!find(t), Date.now() - began)
      if (r.kind === 'skip') return go(at + 1)
      if (r.kind === 'wait') return setShown(null)
      const el = find(ADMIN_TOUR[r.index]!.target)!
      if (!scrolled) {
        el.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
        scrolled = true
      }
      const rect = el.getBoundingClientRect()
      setShown((s) => (s && s.index === r.index && sameRect(s.rect, rect) ? s : { index: r.index, rect }))
    }
    tick()
    const id = setInterval(tick, POLL_MS)
    return () => clearInterval(id)
  }, [at, go])

  const step = shown ? ADMIN_TOUR[shown.index]! : null
  const last = shown?.index === ADMIN_TOUR.length - 1
  return (
    <Ctx.Provider value={{ start: () => go(0) }}>
      {children}
      {step && shown ? (
        <>
          <div
            aria-hidden
            className="pointer-events-none fixed z-40 rounded-xl ring-4 ring-accent"
            style={{ left: shown.rect.left - RING, top: shown.rect.top - RING, width: shown.rect.width + RING * 2, height: shown.rect.height + RING * 2, boxShadow: '0 0 0 9999px rgba(0,0,0,0.45)' }}
          />
          <div role="dialog" aria-label="Tour" aria-live="polite" className="fixed bottom-6 right-6 z-50 flex w-96 max-w-[calc(100vw-3rem)] flex-col gap-3 rounded-2xl border border-line bg-bg p-5 text-ink shadow-lg">
            <p className="text-caption text-muted">
              {shown.index + 1} of {ADMIN_TOUR.length}
            </p>
            <p className="text-body">{step.text}</p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => go(null)}>
                Skip tour
              </Button>
              <Button onClick={() => go(last ? null : shown.index + 1)} autoFocus>
                {last ? 'Done' : 'Next'}
              </Button>
            </div>
          </div>
        </>
      ) : null}
    </Ctx.Provider>
  )
}

const sameRect = (a: DOMRect, b: DOMRect) => a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height

/** "How TODA-GO works", in the rail: starts the tour from the top at any time. */
export function TourButton({ className }: { className?: string }) {
  const { start } = useAdminTour()
  return (
    <button type="button" onClick={start} className={className}>
      How TODA-GO works
    </button>
  )
}

/** Offered once, after the first sign-in on this browser. */
export function TourOffer() {
  const { start } = useAdminTour()
  const [open, setOpen] = useState(() => !tourOffered())
  if (!open) return null
  const answer = (take: boolean) => {
    markTourOffered()
    setOpen(false)
    if (take) start()
  }
  return (
    <section aria-label="Tour offer" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary/10 p-4">
      <p className="text-body">New here? Take a short tour of the admin site.</p>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={() => answer(false)}>
          Not now
        </Button>
        <Button onClick={() => answer(true)}>Take the tour</Button>
      </div>
    </section>
  )
}
