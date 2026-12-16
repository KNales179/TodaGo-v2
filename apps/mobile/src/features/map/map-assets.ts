// The map page and its files, read once from the installed pack (phones: base64 for the WebView bridge).
import { MAP_FILES } from '@todago/map-page/protocol'
import { fsPackStorage, packFileBase64 } from '../../lib/pack/fs-storage'

export interface MapAssets {
  html: string
  files: Record<string, string>
}

let loading: Promise<MapAssets> | null = null

export function loadMapAssets(): Promise<MapAssets> {
  loading ??= (async () => {
    const html = await fsPackStorage.read('live', 'map.html')
    if (!html) throw new Error('map file missing: map.html')
    const files: Record<string, string> = {}
    for (const name of MAP_FILES) {
      const b64 = await packFileBase64(name)
      if (b64 !== null) files[name] = b64
    }
    return { html: new TextDecoder().decode(html), files }
  })().catch((err) => {
    loading = null
    throw err
  })
  return loading
}
