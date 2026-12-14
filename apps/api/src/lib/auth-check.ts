// Who is calling, and may they call this route? Stage 2 Task 5 replaces this stub with the real check.
import type { Request } from 'express'
import type { AppDeps } from '../deps.ts'
import { fail } from './errors.ts'
import type { CallerAccount, Rule } from './rules.ts'

export async function checkRule(_req: Request, rule: Rule, _deps: AppDeps): Promise<CallerAccount | null> {
  if (rule === 'public') return null
  return fail(401, 'unauthenticated')
}
