// Every route is declared here with the rule saying who may call it (spec §12). Startup refuses any Express
// route that did not come through the registry, so a forgotten rule can't ship.
import type { Role } from '@todago/contracts'
import type { Express, Request, Response } from 'express'
import type { ZodType } from 'zod'
import type { AppDeps } from '../deps.ts'
import { checkRule } from './auth-check.ts'

export type Rule = 'public' | Role[]
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete'

/** The calling account, loaded fresh on every request. */
export interface CallerAccount {
  id: string
  roles: Role[]
  email: string
}

export interface Ctx<B = unknown> {
  req: Request
  res: Response
  body: B
  params: Record<string, string>
  account: CallerAccount | null
  deps: AppDeps
}

export interface RouteDef<B = unknown> {
  method: Method
  path: string
  rule: Rule
  body?: ZodType<B>
  status?: number
  /** The route works for an account whose email isn't verified yet (its own account pages). */
  allowUnverified?: boolean
  /** Extra Express middleware run after the rule check (rate limits). */
  before?: ((req: Request, res: Response, next: (err?: unknown) => void) => void)[]
  handler: (ctx: Ctx<B>) => unknown | Promise<unknown>
}

const validRule = (rule: unknown) => rule === 'public' || (Array.isArray(rule) && rule.length > 0)

export class Registry {
  private defs: RouteDef<never>[] = []
  private statics: string[] = []

  /** A public static mount (served by express.static, not a route), listed so the rule list is complete. */
  listStatic(path: string): void {
    this.statics.push(path)
  }

  add<B>(def: RouteDef<B>): void {
    if (!validRule(def.rule)) throw new Error(`unruled_route: ${def.method.toUpperCase()} ${def.path}`)
    this.defs.push(def as unknown as RouteDef<never>)
  }

  list(): { method: string; path: string; rule: Rule; static?: true }[] {
    return [
      ...this.defs.map(({ method, path, rule }) => ({ method, path, rule })),
      ...this.statics.map((path) => ({ method: 'get', path, rule: 'public' as const, static: true as const })),
    ]
  }

  mount(app: Express, deps: AppDeps): void {
    for (const def of this.defs) {
      const run = async (req: Request, res: Response, next: (err?: unknown) => void) => {
        try {
          const account = await checkRule(req, def.rule, deps, { allowUnverified: def.allowUnverified })
          const body = def.body ? def.body.parse(req.body ?? {}) : req.body
          const out = await def.handler({ req, res, body: body as never, params: req.params as Record<string, string>, account, deps })
          if (!res.headersSent) res.status(def.status ?? 200).json(out ?? { ok: true })
        } catch (err) {
          next(err)
        }
      }
      app[def.method](def.path, ...(def.before ?? []), run)
    }
  }
}

interface Layer {
  route?: { path: string; methods: Record<string, boolean> }
}

/** Throws `unruled_route: <METHOD> <path>` for any Express route the registry doesn't know. */
export function assertAllRuled(app: Express, registry: Registry): void {
  const known = new Set(registry.list().map((r) => `${r.method.toUpperCase()} ${r.path}`))
  const stack = (app as unknown as { router: { stack: Layer[] } }).router.stack
  for (const layer of stack) {
    if (!layer.route) continue
    for (const [m, on] of Object.entries(layer.route.methods)) {
      if (!on || m === '_all') continue
      const key = `${m.toUpperCase()} ${layer.route.path}`
      if (!known.has(key)) throw new Error(`unruled_route: ${key}`)
    }
  }
}
