import type { RequestHandler } from 'express'

/** Allows the listed origins (all when none are listed) and answers preflight requests. */
export function cors(origins: string[]): RequestHandler {
  return (req, res, next) => {
    const origin = req.headers.origin
    if (origin && (origins.length === 0 || origins.includes(origin))) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Range')
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
      // The admin map reads the pack's map.pmtiles with range requests from another origin.
      res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Accept-Ranges, Content-Length, ETag')
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end()
      return
    }
    next()
  }
}
