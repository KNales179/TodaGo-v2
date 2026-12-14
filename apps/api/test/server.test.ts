import { afterEach, describe, expect, it } from 'vitest'
import type http from 'node:http'
import { sweepSteps } from '../src/lib/sweep.ts'
import { start } from '../src/server.ts'
import { useTestDb } from './helpers/db.ts'
import { testDeps } from './helpers/deps.ts'

useTestDb()

let server: http.Server | null = null
afterEach(async () => {
  sweepSteps.splice(sweepSteps.findIndex((s) => s.name === 'probe'), 1)
  if (server?.listening) await new Promise((r) => server!.close(r))
})

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('the running server', () => {
  it('runs the sweep on a timer and stops it on close', async () => {
    let runs = 0
    sweepSteps.push({ name: 'probe', run: async () => ++runs })
    const deps = testDeps()
    server = await start(deps, 0, { sweepMs: 40 })
    await wait(300)
    expect(runs).toBeGreaterThanOrEqual(3)
    await deps.realtime?.close()
    await new Promise((r) => server!.close(r))
    const after = runs
    await wait(200)
    expect(runs).toBe(after)
  })
})
