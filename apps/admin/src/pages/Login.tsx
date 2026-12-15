// Staff sign-in (spec §15): email and password, then the authenticator code (verify), or first-time setup.
// In demo mode (spec §16) the demo admin login is listed, and its current code is shown and filled in.
import { useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { useApi, useAuth } from '../app/context.tsx'
import { Logo } from '../components/Logo.tsx'
import { Button, Field } from '../components/ui.tsx'
import { groupSecret, loginStep } from '../lib/auth.logic.ts'
import { failureText } from '../lib/errors.ts'

type Step = { kind: 'password' } | { kind: 'verify'; mfaToken: string; demoCode?: string } | { kind: 'setup'; mfaToken: string; secret: string; otpauthUrl: string }

export function Login() {
  const api = useApi()
  const auth = useAuth()
  const nav = useNavigate()
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/'
  const [step, setStep] = useState<Step>({ kind: 'password' })
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const demo = useQuery({ queryKey: ['demo'], queryFn: () => api.demo(), retry: false, staleTime: Infinity, enabled: auth.status !== 'in' })
  const demoLogins = demo.data?.logins.filter((l) => l.role === 'admin') ?? []

  if (auth.status === 'in') return <Navigate to={from} replace />

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (err) {
      setError(failureText(err))
    } finally {
      setBusy(false)
    }
  }

  const submitPassword = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      const out = await api.login(email.trim(), password)
      const next = loginStep(out)
      if (next === 'not_staff') {
        // The password was right but this is a passenger or driver: drop the tokens it was given.
        if ('refreshToken' in out) void api.logout(out.refreshToken).catch(() => {})
        setError(failureText({ code: 'not_staff' }))
        return
      }
      if ('mfa' in out && out.mfa === 'setup') {
        setCode('')
        setStep({ kind: 'setup', mfaToken: out.mfaToken, secret: out.secret, otpauthUrl: out.otpauthUrl })
      } else {
        const v = out as { mfaToken: string; demoCode?: string }
        setCode(v.demoCode ?? '')
        setStep({ kind: 'verify', mfaToken: v.mfaToken, ...(v.demoCode ? { demoCode: v.demoCode } : {}) })
      }
    })
  }

  const submitCode = (e: FormEvent) => {
    e.preventDefault()
    if (step.kind === 'password') return
    void run(async () => {
      const tokens = await api.mfa(step.mfaToken, code.trim())
      await auth.signIn(tokens)
      nav(from, { replace: true })
    })
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface p-6 font-body text-ink">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-bg p-8 shadow-sm">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <Logo size={56} />
          <h1 className="font-display text-heading font-extrabold">TODA-GO Admin</h1>
          <p className="text-caption text-muted">{step.kind === 'password' ? 'Sign in with your staff account.' : step.kind === 'verify' ? 'Enter the code from your authenticator app.' : 'Set up two-step sign-in.'}</p>
        </div>

        {step.kind === 'password' ? (
          <form onSubmit={submitPassword} className="flex flex-col gap-4" noValidate>
            <Field label="Email">{(p) => <input {...p} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />}</Field>
            <Field label="Password">{(p) => <input {...p} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />}</Field>
            {error ? (
              <p role="alert" className="text-caption text-error">
                {error}
              </p>
            ) : null}
            <Button type="submit" loading={busy} disabled={!email || !password}>
              Sign in
            </Button>
            {demoLogins.length ? (
              <section aria-label="Demo logins" className="flex flex-col gap-2 rounded-xl bg-surface p-4 text-caption">
                <p className="font-semibold text-ink">Demo logins</p>
                {demoLogins.map((l) => (
                  <div key={l.email} className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-ink">{l.email}</p>
                      <p className="text-muted">Password: {l.password}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label="Use the demo admin login"
                      onClick={() => {
                        setEmail(l.email)
                        setPassword(l.password)
                        setError(null)
                      }}
                    >
                      Use
                    </Button>
                  </div>
                ))}
              </section>
            ) : null}
          </form>
        ) : (
          <form onSubmit={submitCode} className="flex flex-col gap-4" noValidate>
            {step.kind === 'setup' ? (
              <div className="flex flex-col gap-2 rounded-xl bg-surface p-4 text-caption">
                <p>1. Add TODA-GO to an authenticator app with this key:</p>
                <code className="select-all rounded-md bg-bg px-2 py-1 text-center font-mono text-body tracking-wider text-ink">{groupSecret(step.secret)}</code>
                <p>
                  Or on this device,{' '}
                  <a href={step.otpauthUrl} className="font-semibold text-primary underline">
                    open it in your authenticator app
                  </a>
                  .
                </p>
                <p>2. Enter the 6-digit code it shows.</p>
              </div>
            ) : null}
            {step.kind === 'verify' && step.demoCode ? (
              <p role="status" className="rounded-xl bg-surface p-3 text-center font-mono text-caption font-semibold tracking-wider text-ink">
                {`Demo code: ${step.demoCode}`}
              </p>
            ) : null}
            <Field label="6-digit code">
              {(p) => (
                <input
                  {...p}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  className={`${p.className} text-center font-mono tracking-[0.4em]`}
                />
              )}
            </Field>
            {error ? (
              <p role="alert" className="text-caption text-error">
                {error}
              </p>
            ) : null}
            <Button type="submit" loading={busy} disabled={code.length !== 6}>
              Verify
            </Button>
            <Button variant="ghost" onClick={() => (setStep({ kind: 'password' }), setError(null))}>
              Back
            </Button>
          </form>
        )}
      </div>
    </main>
  )
}
