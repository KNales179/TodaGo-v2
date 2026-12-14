import request from 'supertest'
import { createApp } from '../../src/app.ts'
import type { Config } from '../../src/config.ts'
import type { Registry } from '../../src/lib/rules.ts'
import { testDeps } from './deps.ts'

/** A fresh app on the test database, its deps (mailer, clock) and a supertest agent. */
export function makeTestApp(over: Partial<Config> = {}, extra?: (r: Registry) => void) {
  const deps = testDeps(over)
  const { app, registry } = createApp(deps, extra)
  return { app, registry, deps, http: request(app) }
}

/** The 6-digit code in the last email sent to `to`. */
export function lastCode(sent: { to: string; text: string }[], to: string): string {
  const mail = sent.filter((m) => m.to === to).at(-1)
  const code = mail?.text.match(/\b(\d{6})\b/)?.[1]
  if (!code) throw new Error(`no code mailed to ${to}`)
  return code
}

export const PASSENGER = { role: 'passenger', email: 'ana@mail.com', password: 'secret-pass-1', name: 'Ana Cruz', phone: '09171234567' } as const
export const DRIVER = {
  role: 'driver',
  email: 'ben@mail.com',
  password: 'secret-pass-2',
  name: 'Ben Reyes',
  phone: '09181234567',
  licenseNo: 'D01-23-456789',
  plate: 'ABC 123',
  trikeColor: 'yellow',
  capacity: 4,
} as const
