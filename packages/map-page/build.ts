// Builds map.html: MapLibre GL JS (its worker inlined as a string, started from a blob URL), pmtiles, the style and
// the page script, all in one file with no outside requests. `pnpm --filter @todago/map-page build` → dist/map.html.
import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const here = import.meta.dirname
const require = createRequire(import.meta.url)
const maplibreDist = dirname(require.resolve('maplibre-gl/dist/maplibre-gl.css'))

async function bundle(entry: string, format: 'esm' | 'iife', define: Record<string, string> = {}): Promise<string> {
  const out = await build({ entryPoints: [entry], bundle: true, format, minify: true, write: false, target: 'es2020', define, legalComments: 'none', logLevel: 'error' })
  return out.outputFiles[0]!.text
}

export async function buildMapHtml(): Promise<string> {
  const worker = await bundle(join(maplibreDist, 'maplibre-gl-worker.mjs'), 'esm')
  const page = await bundle(join(here, 'src', 'page.ts'), 'iife', { __WORKER__: JSON.stringify(worker) })
  const css = readFileSync(join(maplibreDist, 'maplibre-gl.css'), 'utf8')
  // `</script` can't appear inside an inline script; escape it the way JSON allows.
  const script = page.replace(/<\/script/gi, '<\\/script')
  return [
    '<!DOCTYPE html>',
    '<html><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">',
    `<style>${css}\nhtml,body,#map{margin:0;padding:0;width:100%;height:100%;overflow:hidden;touch-action:none;background:transparent}</style>`,
    '</head><body><div id="map"></div>',
    `<script>${script}</script>`,
    '</body></html>',
  ].join('\n')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const html = await buildMapHtml()
  mkdirSync(join(here, 'dist'), { recursive: true })
  writeFileSync(join(here, 'dist', 'map.html'), html)
  console.log(`dist/map.html: ${(html.length / 1024 / 1024).toFixed(2)} MB`)
}
