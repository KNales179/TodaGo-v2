// Every route, called by every kind of caller: the rule decides who gets past the door, and nobody else does.
// Generated from the registry, so a new route is covered the moment it exists.
import { describe, expect, it } from 'vitest'
import type { Rule } from '../src/lib/rules.ts'
import { seedAccount, type Caller } from './helpers/accounts.ts'
import { makeTestApp } from './helpers/app.ts'
import { useTestDb } from './helpers/db.ts'

useTestDb()

const CALLERS: (Caller | 'none')[] = ['none', 'passenger', 'driver', 'president', 'admin', 'superAdmin']
const UNUSED_ID = '0123456789abcdef01234567'

/** Who a rule admits, written out independently of the app's own check. */
function admitted(rule: Rule, caller: Caller | 'none'): boolean {
  if (rule === 'public') return true
  if (caller === 'none') return false
  const holds = new Set<string>([caller])
  if (caller === 'president') holds.add('driver')
  if (caller === 'superAdmin') holds.add('admin')
  return rule.some((r) => holds.has(r))
}

const routes = makeTestApp().registry.list().filter((r) => !r.static)

describe('every route as every role', () => {
  it('the registry lists the app routes', () => expect(routes.length).toBeGreaterThan(30))

  for (const route of routes) {
    for (const caller of CALLERS) {
      const allow = admitted(route.rule, caller)
      it(`${route.method.toUpperCase()} ${route.path} as ${caller} → ${allow ? 'past the rule' : 'refused'}`, async () => {
        const t = makeTestApp()
        const path = route.path.replace(/:[A-Za-z]+/g, UNUSED_ID)
        let req = t.http[route.method as 'get' | 'post' | 'put' | 'patch' | 'delete'](path)
        if (caller !== 'none') req = req.set((await seedAccount(t.deps, caller)).auth)
        const res = route.method === 'get' || route.method === 'delete' ? await req : await req.send({})
        // The rule's own refusals are `unauthenticated` and `forbidden`; any other answer (even a 403 such as
        // driver_unverified) means the caller got past the rule and a business check answered.
        if (allow) expect(['unauthenticated', 'forbidden'], `${res.status} ${JSON.stringify(res.body)}`).not.toContain(res.body?.error)
        else {
          expect(res.status).toBe(caller === 'none' ? 401 : 403)
          expect(res.body.error).toBe(caller === 'none' ? 'unauthenticated' : 'forbidden')
        }
      })
    }
  }
})
