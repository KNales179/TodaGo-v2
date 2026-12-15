// The admin site's UI kit (spec §15): brand tokens only, visible focus, labelled controls.
import type { UseQueryResult } from '@tanstack/react-query'
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { failureText } from '../lib/errors.ts'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

export const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-primary text-onPrimary hover:bg-primary/90',
  secondary: 'bg-surface text-ink border border-line hover:bg-line/60',
  danger: 'bg-error text-bg hover:bg-error/90',
  ghost: 'text-primary hover:bg-primary/10',
}

export function Button({
  variant = 'primary',
  loading = false,
  size = 'md',
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'h-8 px-3 text-caption' : 'h-10 px-4 text-body',
        VARIANTS[variant],
        focusRing,
        className,
      )}
    >
      {loading ? <Spinner small /> : null}
      {children}
    </button>
  )
}

const inputCls = cx('w-full rounded-lg border border-line bg-bg px-3 py-2 text-body text-ink placeholder:text-muted aria-[invalid=true]:border-error', focusRing)

/** A label above one control, with an optional hint and error, wired with ids for screen readers. */
export function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string
  error?: string | undefined
  hint?: string
  children: (props: { id: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string; className: string }) => ReactNode
}) {
  const id = useId()
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-err` : ''].filter(Boolean).join(' ') || undefined
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-caption font-semibold text-ink">
        {label}
      </label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy, className: inputCls })}
      {hint ? (
        <p id={`${id}-hint`} className="text-caption text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-err`} className="text-caption text-error">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export function Card({ children, className, title, tour }: { children: ReactNode; className?: string; title?: string; tour?: string }) {
  return (
    <section className={cx('rounded-xl border border-line bg-surface p-4', className)} aria-label={title} data-tour={tour}>
      {title ? <h2 className="mb-3 font-display text-section font-bold text-ink">{title}</h2> : null}
      {children}
    </section>
  )
}

type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'info'
const TONES: Record<Tone, string> = {
  neutral: 'bg-line text-ink',
  good: 'bg-primary/15 text-primary',
  warn: 'bg-gold/25 text-ink',
  bad: 'bg-error/15 text-error',
  info: 'bg-surface text-muted border border-line',
}
export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-caption font-semibold', TONES[tone])}>{children}</span>
}

export function Spinner({ small = false, label }: { small?: boolean; label?: string }) {
  return (
    <span role={label ? 'status' : undefined} className="inline-flex items-center gap-2 text-muted">
      <span aria-hidden className={cx('animate-spin rounded-full border-2 border-current border-t-transparent', small ? 'h-4 w-4' : 'h-6 w-6')} />
      {label ? <span className="text-caption">{label}</span> : null}
    </span>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-line p-8 text-center text-body text-muted">{children}</p>
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-error/40 bg-error/10 p-4 text-body text-error">
      <span>{failureText(error)}</span>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  )
}

/** Loading, error (with retry) and empty states for one query; children get the data. */
export function QueryView<T>({ q, empty, isEmpty, children }: { q: UseQueryResult<T>; empty?: ReactNode; isEmpty?: (d: T) => boolean; children: (d: T) => ReactNode }) {
  if (q.isPending) return <Spinner label="Loading…" />
  if (q.isError) return <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
  if (empty && isEmpty?.(q.data)) return <Empty>{empty}</Empty>
  return <>{children(q.data)}</>
}

export function PageHeader({ title, sub, actions, tour }: { title: string; sub?: string; actions?: ReactNode; tour?: string }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4" data-tour={tour}>
      <div>
        <h1 className="font-display text-heading font-extrabold text-ink">{title}</h1>
        {sub ? <p className="mt-1 text-body text-muted">{sub}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  )
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** A modal dialog: Escape closes it, Tab stays inside, focus returns to where it was. */
export function Dialog({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const titleId = useId()
  // Kept in a ref so a parent re-render (a new inline onClose) never re-runs the focus effect below.
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const box = ref.current
    const first = box?.querySelector<HTMLElement>(FOCUSABLE)
    ;(first ?? box)?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeRef.current()
        return
      }
      if (e.key !== 'Tab' || !box) return
      const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)]
      if (!items.length) return
      const [a, z] = [items[0]!, items[items.length - 1]!]
      if (e.shiftKey && document.activeElement === a) {
        e.preventDefault()
        z.focus()
      } else if (!e.shiftKey && document.activeElement === z) {
        e.preventDefault()
        a.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      before?.focus?.()
    }
  }, [])
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-2xl bg-bg p-6 shadow-xl">
        <h2 id={titleId} className="mb-4 font-display text-section font-bold text-ink">
          {title}
        </h2>
        <div className="flex flex-col gap-4">{children}</div>
        {footer ? <div className="mt-6 flex justify-end gap-2">{footer}</div> : null}
      </div>
    </div>
  )
}

/** A filter row of choices shown as tabs-like buttons. */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-line bg-surface p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx('rounded-md px-3 py-1 text-caption font-semibold', o.value === value ? 'bg-bg text-ink shadow-sm' : 'text-muted hover:text-ink', focusRing)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** A plain data table with a caption for screen readers. */
export function Table({ caption, head, children }: { caption: string; head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full text-left text-body">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-surface text-caption text-muted">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-4 py-2 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  )
}

export const td = 'px-4 py-3 align-top text-ink'
