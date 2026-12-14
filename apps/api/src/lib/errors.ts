import type { ErrorRequestHandler } from 'express'
import { ZodError } from 'zod'

/** An expected failure with an HTTP status and a stable code (spec §12 table). */
export class ApiError extends Error {
  status: number
  code: string
  extra?: Record<string, unknown>
  constructor(status: number, code: string, extra?: Record<string, unknown>) {
    super(code)
    this.status = status
    this.code = code
    this.extra = extra
  }
}

export function fail(status: number, code: string, extra?: Record<string, unknown>): never {
  throw new ApiError(status, code, extra)
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: err.code, ...err.extra })
    return
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: 'validation_failed', issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) })
    return
  }
  if ((err as { type?: string })?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'invalid_json' })
    return
  }
  console.error(err)
  res.status(500).json({ error: 'internal' })
}
