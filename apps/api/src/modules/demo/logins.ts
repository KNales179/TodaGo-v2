// The four demo logins (spec §16), shown on both login screens. example.com is reserved: no real inbox is mailed.
import type { DemoLoginOut } from '@todago/contracts'
import { PEOPLE } from '@todago/demo'

export const DEMO_PASSWORD = 'demo-todago'
/** The demo admin's authenticator secret (base32, 20 bytes). Public on purpose: demo mode shows its codes. */
export const DEMO_TOTP_SECRET = 'TODAGODEMOADMINXSECRETXTODAGOXDM'

export const DEMO_LOGINS: DemoLoginOut[] = [
  { role: 'passenger', email: 'passenger.demo@example.com', password: DEMO_PASSWORD, name: PEOPLE.passengers[0]!.name },
  { role: 'driver', email: 'driver.demo@example.com', password: DEMO_PASSWORD, name: PEOPLE.drivers[0]!.name },
  { role: 'president', email: 'president.demo@example.com', password: DEMO_PASSWORD, name: PEOPLE.drivers[1]!.name },
  { role: 'admin', email: 'admin.demo@example.com', password: DEMO_PASSWORD, name: 'Demo Admin' },
]
