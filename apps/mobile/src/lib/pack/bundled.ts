// Installs the town pack bundled in the app (spec §16) when the phone has none, so the first open needs no
// download and the phone demo works with no server. A copy that fails its check is left alone: the download
// screen takes over as before.
import { installedPack } from '@todago/core'
import { Asset } from 'expo-asset'
import { File } from 'expo-file-system'
import { bundledMatches } from './bundled.logic.ts'
import { fsPackStorage, sha256Hex } from './fs-storage.ts'

const MANIFEST = require('../../../assets/pack/manifest.pak') as number
const FILES: Record<string, number> = {
  'roads.bin': require('../../../assets/pack/roads.pak') as number,
  'road-names.json': require('../../../assets/pack/road-names.pak') as number,
  'places.json': require('../../../assets/pack/places.pak') as number,
  'boundary.json': require('../../../assets/pack/boundary.pak') as number,
  'fares.json': require('../../../assets/pack/fares.pak') as number,
}

const bytesOf = async (mod: number) => {
  const [asset] = await Asset.loadAsync(mod)
  if (!asset?.localUri) throw new Error('bundled pack asset has no local file')
  return new File(asset.localUri).bytes()
}

/** True when it installed the bundled pack; false when one was already there or the copy didn't check out. */
export async function installBundledPack(): Promise<boolean> {
  if (await installedPack(fsPackStorage)) return false
  const manifestBytes = await bytesOf(MANIFEST)
  const manifest = JSON.parse(new TextDecoder().decode(manifestBytes))
  const files: Record<string, Uint8Array> = {}
  for (const [name, mod] of Object.entries(FILES)) files[name] = await bytesOf(mod)
  if (!(await bundledMatches(manifest, files, sha256Hex))) return false
  // The same order as a download: every file, then the manifest last, so a cut-off install reads as none.
  await fsPackStorage.clear('live')
  for (const [name, bytes] of Object.entries(files)) await fsPackStorage.write('live', name, bytes)
  await fsPackStorage.write('live', 'manifest.json', manifestBytes)
  return true
}
