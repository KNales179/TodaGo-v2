// Fetches OpenStreetMap data from the Overpass API for a pack build.
// Public Overpass servers are often busy, so this rotates mirrors, backs off, and caches the answer:
// a pack is rebuilt rarely and by hand, and a cached response makes rebuilds repeatable.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
]

interface FetchOverpassOptions {
  cacheFile: string
  fetchImpl?: typeof fetch
  maxAttempts?: number
  baseDelayMs?: number
  sleep?: (ms: number) => Promise<void>
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export async function fetchOverpass(query: string, opts: FetchOverpassOptions): Promise<unknown> {
  if (existsSync(opts.cacheFile)) return JSON.parse(readFileSync(opts.cacheFile, 'utf8'))

  const fetchImpl = opts.fetchImpl ?? fetch
  const sleep = opts.sleep ?? defaultSleep
  const maxAttempts = opts.maxAttempts ?? 6
  const baseDelayMs = opts.baseDelayMs ?? 5000
  let lastProblem = 'no attempt made'

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (attempt > 0) await sleep(baseDelayMs * 2 ** (attempt - 1))
    const url = OVERPASS_MIRRORS[attempt % OVERPASS_MIRRORS.length]
    try {
      const res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'sakto-pack-build/0.1' },
        body: new URLSearchParams({ data: query }).toString(),
      })
      const text = await res.text()
      if (!res.ok) {
        lastProblem = `HTTP ${res.status} from ${url}`
        continue
      }
      let parsed: unknown
      try {
        parsed = JSON.parse(text)
      } catch {
        lastProblem = `non-JSON answer (HTTP ${res.status}) from ${url}`
        continue
      }
      if (!parsed || !Array.isArray((parsed as { elements?: unknown }).elements)) {
        lastProblem = `answer without elements (HTTP ${res.status}) from ${url}`
        continue
      }
      mkdirSync(dirname(opts.cacheFile), { recursive: true })
      writeFileSync(opts.cacheFile, text)
      return parsed
    } catch (err) {
      lastProblem = `${(err as Error).message} from ${url}`
    }
  }
  throw new Error(`Overpass failed after ${maxAttempts} attempts; last: ${lastProblem}`)
}
