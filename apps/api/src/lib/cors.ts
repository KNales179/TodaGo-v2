import type { RequestHandler } from 'express'

/** Allows the listed origins (all when none are listed) and answers preflight requests. */
export function cors(origins: string[]): RequestHandler {
  return (req, res, next) => {
    const origin = req.headers.origin
    if (origin && (origins.length === 0 || origins.includes(origin))) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS')
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end()
      return
    }
    next()
  }
}
