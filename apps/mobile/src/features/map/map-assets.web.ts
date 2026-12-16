// The map page and its files in the browser: whole ArrayBuffers, posted to the iframe.
import { MAP_FILES } from '@todago/map-page/protocol'
import { fsPackStorage } from '../../lib/pack/fs-storage'

export interface MapAssets {
  html: string
  bytes: Record<string, ArrayBuffer>
}

let loading: Promise<MapAssets> | null = null

export function loadMapAssets(): Promise<MapAssets> {
  loading ??= (async () => {
    const html = await fsPackStorage.read('live', 'map.html')
    if (!html) throw new Error('map file missing: map.html')
    const bytes: Record<string, ArrayBuffer> = {}
    for (const name of MAP_FILES) {
      const b = await fsPackStorage.read('live', name)
      if (!b) throw new Error(`map file missing: ${name}`)
      bytes[name] = b.slice().buffer
    }
    return { html: new TextDecoder().decode(html), bytes }
  })().catch((err) => {
    loading = null
    throw err
  })
  return loading
}
