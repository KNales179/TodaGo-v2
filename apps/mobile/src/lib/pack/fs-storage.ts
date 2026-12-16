// PackStorage on the phone (spec §10/§14): Paths.document/pack/{live,staging}/<name>, via expo-file-system's File API.
import type { PackArea, PackStorage } from '@todago/core'
import * as Crypto from 'expo-crypto'
import { Directory, File, Paths } from 'expo-file-system'

const dir = (area: PackArea) => new Directory(Paths.document, 'pack', area)

export const fsPackStorage: PackStorage = {
  async read(area, name) {
    const f = new File(dir(area), name)
    return f.exists ? await f.bytes() : null
  },
  async write(area, name, bytes) {
    const d = dir(area)
    if (!d.exists) d.create({ intermediates: true, idempotent: true })
    const f = new File(d, name)
    if (!f.exists) f.create({ overwrite: true })
    await f.write(bytes)
  },
  async clear(area) {
    const d = dir(area)
    if (d.exists) d.delete()
  },
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes as Uint8Array<ArrayBuffer>)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** An installed pack file as base64, for handing to the map page through the WebView bridge; null when missing. */
export async function packFileBase64(name: string): Promise<string | null> {
  const f = new File(dir('live'), name)
  return f.exists ? await f.base64() : null
}
