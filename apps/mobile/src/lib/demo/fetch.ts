// A stand-in fetch that answers from the demo server (spec §16), so the app's own client and session work unchanged.
import type { DemoServer } from './server.ts'

export function demoFetch(server: DemoServer): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    const res = await server.handle((init?.method ?? 'GET').toUpperCase(), `${url.pathname}${url.search}`, body)
    // The app reads only ok, status and json(); a plain object avoids depending on a Response polyfill.
    return { ok: res.status < 400, status: res.status, json: async () => res.body } as unknown as Response
  }) as typeof fetch
}
