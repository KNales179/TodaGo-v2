import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AuthProvider, useAuth } from '../src/app/context.tsx'
import { createSession, REFRESH_KEY, sessionTokenStore } from '../src/lib/api/session.ts'
import { fakeApi, meWith } from './render.tsx'

function Probe() {
  const a = useAuth()
  return (
    <div>
      <p>status:{a.status}</p>
      <button type="button" onClick={() => void a.signIn({ accessToken: 'a', refreshToken: 'r' }).catch((e: { code: string }) => (document.title = e.code))}>
        in
      </button>
    </div>
  )
}

const mount = (api = fakeApi(), fetchImpl: typeof fetch = (async () => new Response('{}', { status: 500 })) as unknown as typeof fetch) => {
  const session = createSession(sessionTokenStore(), fetchImpl, 'http://api.test')
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider api={api} session={session} offline={false}>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  )
  return session
}

describe('AuthProvider', () => {
  it('with nothing stored, is signed out', async () => {
    mount()
    expect(await screen.findByText('status:out')).toBeTruthy()
  })

  it('refuses an account without an admin role and drops its tokens', async () => {
    const session = mount(fakeApi({ me: async () => meWith(['driver']) }))
    await screen.findByText('status:out')
    screen.getByRole('button', { name: 'in' }).click()
    await waitFor(() => expect(document.title).toBe('not_staff'))
    expect(session.current()).toBeNull()
    expect(sessionStorage.getItem(REFRESH_KEY)).toBeNull()
    expect(screen.getByText('status:out')).toBeTruthy()
  })

  it('restores the tab session and signs in', async () => {
    sessionStorage.setItem(REFRESH_KEY, 'r1')
    const fetchImpl = (async () => new Response(JSON.stringify({ accessToken: 'a2', refreshToken: 'r2' }), { status: 200 })) as unknown as typeof fetch
    mount(fakeApi(), fetchImpl)
    expect(await screen.findByText('status:in')).toBeTruthy()
  })
})
