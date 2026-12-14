import { useEffect, useState } from 'react'
import type { Mode } from '@todago/config'
import { Logo } from './Logo.tsx'

const darkQuery = () => (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null)

export function App() {
  const [mode, setMode] = useState<Mode>(darkQuery()?.matches ? 'dark' : 'light')
  useEffect(() => {
    const q = darkQuery()
    if (!q) return
    const on = () => setMode(q.matches ? 'dark' : 'light')
    q.addEventListener('change', on)
    return () => q.removeEventListener('change', on)
  }, [])

  return (
    <main className="min-h-screen bg-bg text-ink font-body flex flex-col items-center justify-center gap-6 p-6">
      <Logo size={96} mode={mode} />
      <h1 className="font-display font-extrabold text-heading">TODA-GO Admin</h1>
      <p className="text-muted text-body">Coming in stage 5.</p>
    </main>
  )
}
