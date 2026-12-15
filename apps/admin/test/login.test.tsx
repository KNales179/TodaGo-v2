import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeApi, renderSite } from './render.tsx'

describe('sign-in page', () => {
  it('refuses a non-staff account even with the right password, and revokes its tokens', async () => {
    const api = fakeApi({ login: async () => ({ accessToken: 'a', refreshToken: 'r-passenger', account: { roles: ['passenger'] } }) })
    const { auth } = renderSite({ api, path: '/login', auth: { status: 'out', me: null } })
    await userEvent.type(screen.getByLabelText('Email'), 'ana@mail.com')
    await userEvent.type(screen.getByLabelText('Password'), 'secret-pass-1')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('This site is for TODA-GO staff.')).toBeTruthy()
    expect(api.logout).toHaveBeenCalledWith('r-passenger')
    expect(auth.signIn).not.toHaveBeenCalled()
  })

  it('verify: asks for the code, then signs in and opens the dashboard', async () => {
    const tokens = { accessToken: 'a', refreshToken: 'r', account: { roles: ['admin'] } }
    const api = fakeApi({ login: async () => ({ mfa: 'verify', mfaToken: 'm1' }), mfa: async () => tokens })
    const signIn = vi.fn(async () => {})
    renderSite({ api, path: '/login', auth: { status: 'out', me: null, signIn } })
    await userEvent.type(screen.getByLabelText('Email'), 'admin@todago.ph')
    await userEvent.type(screen.getByLabelText('Password'), 'pw-12345678')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    await userEvent.type(await screen.findByLabelText('6-digit code'), '123456')
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }))
    await waitFor(() => expect(api.mfa).toHaveBeenCalledWith('m1', '123456'))
    expect(signIn).toHaveBeenCalledWith(tokens)
  })

  it('setup: shows the grouped secret and the authenticator link', async () => {
    const api = fakeApi({ login: async () => ({ mfa: 'setup', mfaToken: 'm1', secret: 'JBSWY3DPEHPK3PXP', otpauthUrl: 'otpauth://totp/TODA-GO:a?secret=JBSWY3DPEHPK3PXP' }) })
    renderSite({ api, path: '/login', auth: { status: 'out', me: null } })
    await userEvent.type(screen.getByLabelText('Email'), 'admin@todago.ph')
    await userEvent.type(screen.getByLabelText('Password'), 'pw-12345678')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('JBSW Y3DP EHPK 3PXP')).toBeTruthy()
    expect(screen.getByRole('link', { name: /authenticator app/i }).getAttribute('href')).toBe('otpauth://totp/TODA-GO:a?secret=JBSWY3DPEHPK3PXP')
  })

  it('shows the API error for a wrong password', async () => {
    const { ApiFailure } = await import('../src/lib/api/http.ts')
    const api = fakeApi({ login: async () => { throw new ApiFailure(401, 'bad_credentials') } })
    renderSite({ api, path: '/login', auth: { status: 'out', me: null } })
    await userEvent.type(screen.getByLabelText('Email'), 'admin@todago.ph')
    await userEvent.type(screen.getByLabelText('Password'), 'nope-nope')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Wrong email or password.')).toBeTruthy()
  })
})
