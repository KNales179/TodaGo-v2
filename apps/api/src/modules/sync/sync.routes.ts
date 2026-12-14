// The app's one small check on every open (spec §10), and the town pack files it downloads.
import type { SyncOut } from '@todago/contracts'
import express, { type Express } from 'express'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { AppDeps } from '../../deps.ts'
import { getMeta } from '../../lib/meta.ts'
import type { Registry } from '../../lib/rules.ts'
import { currentFares } from '../fares/fares.service.ts'
import { TODA_PACK_KEY } from '../todas/todas.service.ts'

const TOWN = 'lucena'

/** The installed town pack's identity, read once at startup; null when the folder has no pack. */
function townPackInfo(packsDir: string): SyncOut['townPack'] {
  const file = join(resolve(packsDir), TOWN, 'manifest.json')
  if (!existsSync(file)) return null
  const bytes = readFileSync(file)
  const manifest = JSON.parse(bytes.toString('utf8')) as { town: string; version: number }
  return { town: manifest.town, version: manifest.version, manifestSha256: createHash('sha256').update(bytes).digest('hex') }
}

/** Serves /packs: the manifest is always re-checked, the other files are cached for a day. */
export function mountPacks(app: Express, deps: AppDeps): void {
  app.use(
    '/packs',
    express.static(resolve(deps.config.packsDir), {
      dotfiles: 'deny',
      index: false,
      fallthrough: true,
      setHeaders: (res, path) => res.setHeader('Cache-Control', path.endsWith('manifest.json') ? 'no-cache' : 'public, max-age=86400, immutable'),
    }),
  )
}

export function syncRoutes(r: Registry, deps: AppDeps): void {
  const townPack = townPackInfo(deps.config.packsDir)
  r.listStatic('/packs/*')
  r.add({
    method: 'get',
    path: '/v1/sync',
    rule: 'public',
    handler: async (): Promise<SyncOut> => {
      const [todaVersion, fares] = await Promise.all([getMeta(TODA_PACK_KEY), currentFares(deps.now())])
      return { townPack, todaPack: { version: todaVersion }, fares: { version: fares.version } }
    },
  })
}
