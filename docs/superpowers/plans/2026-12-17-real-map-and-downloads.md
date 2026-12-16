# Real map, one download, and the demo on the web — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the phone's stand-in road drawing with Sakto's MapLibre map (3D tilt, place icons, offline from the
pack), make the first open download everything (no bundled pack), keep admin data on the phone, and make the demo run
in a browser.

**Architecture:** A new `@todago/map-page` package holds Sakto's style (ported) and a page script; esbuild bundles it
with MapLibre GL JS 6 and pmtiles into one `map.html` that ships in the town pack. The phone hosts that page in a
`react-native-webview` (web: an iframe) and feeds it the pack's `map.pmtiles` and font files by message. Storage gets
web implementations (IndexedDB, localStorage); the pack downloads from its own URL, served locally by a tiny static
server.

**Tech Stack:** Expo SDK 58 / RN 0.88, react-native-webview 14.0.1, maplibre-gl 6.22.0, pmtiles 4.5.0, esbuild 0.28,
Vitest 3, pnpm 10 (hoisted).

**Spec:** `docs/superpowers/specs/2026-12-17-real-map-and-downloads-design.md`

## Global Constraints

- Never `git push`. Commit on `main`, locally. Never touch `toda-go/Backend`, `toda-go/Frontend`, `toda-go/WebAdmin` or Sakto's repo (read and copy only).
- Runs in Expo Go (no native modules beyond Expo Go's set) and in the browser (`expo start --web`).
- TS 6 strict, erasable syntax only (no enums, no parameter properties, no namespaces).
- Run tests per package: `pnpm --filter <pkg> test`; typecheck per package: `pnpm --filter <pkg> typecheck`.
- Map look: Sakto's `lucenaStyle` layers and colours; the route line uses `brand.colors[mode].primary`, alternatives `muted`, travelled `accent`.
- Tilt: flat by default; tilted = pitch 55, bearing −17; buildings rise from zoom 13 to full height at 15.
- Pack URL: `EXPO_PUBLIC_PACK_URL` (no trailing slash, the folder holding `lucena/`), else `http://<dev host>:4100`. API URL: `EXPO_PUBLIC_API_URL`, else `http://<dev host>:4000`. Dev host = Expo's `hostUri` host on native, `window.location.hostname` on web, else `localhost`.
- Every string the user reads goes through i18n, in `en.ts` and `fil.ts`.

## Review Focus

1. The pack server or Wi-Fi drops mid-download — nothing half-installed; Retry works; the app never opens without a pack.
2. A message arrives at the map page before the files finish (a `view` sent early, a second `files` round after remount) — the page applies the latest view once loaded and never initialises twice.
3. The theme flips (light ↔ dark) while a route shows — the route and markers survive the style swap.
4. Demo mode answers `/v1/todas` — the demo's TODAs must never be saved as the real admin data.
5. A browser over plain `http://192.168.x.x` has no `crypto.subtle` — the download must fail with a message, not hang.

---

### Task 1: Dev-host defaults for the API and the pack

**Files:**
- Modify: `apps/mobile/src/lib/env.ts`, `apps/mobile/test/env.test.ts`

**Interfaces:**
- Produces: `devHost(hostUri: string | null | undefined, webHostname: string | null | undefined): string`;
  `apiBase(fromEnv?: string, host?: string): string`; `packBase(fromEnv?: string, host?: string): string`
  (returns the URL of the `lucena` folder, e.g. `http://192.168.1.5:4100/lucena`). `DEFAULT_API` is removed.

- [ ] **Step 1: Write the failing tests** in `env.test.ts`:

```ts
expect(devHost('192.168.1.5:8081', null)).toBe('192.168.1.5')
expect(devHost(null, 'localhost')).toBe('localhost')
expect(devHost(undefined, undefined)).toBe('localhost')
expect(apiBase('https://api.example/', 'x')).toBe('https://api.example')
expect(apiBase(undefined, '192.168.1.5')).toBe('http://192.168.1.5:4000')
expect(packBase('https://static.example/packs/', 'x')).toBe('https://static.example/packs/lucena')
expect(packBase('', '192.168.1.5')).toBe('http://192.168.1.5:4100/lucena')
```

- [ ] **Step 2:** `pnpm --filter mobile exec vitest run test/env.test.ts` → FAIL (`devHost` not exported).
- [ ] **Step 3: Implement.** Defaults read `process.env.EXPO_PUBLIC_API_URL` / `process.env.EXPO_PUBLIC_PACK_URL` as literals (Expo inlines only literals) and `devHost(Constants.expoConfig?.hostUri, globalThis.location?.hostname)`. Grep for `DEFAULT_API` and `PACK_BASE` users and switch them (`town-store.ts`'s `PACK_BASE` becomes `packBase()`).
- [ ] **Step 4:** run the test → PASS; `pnpm --filter mobile typecheck` → exit 0.
- [ ] **Step 5: Commit** `feat(mobile): API and pack URLs default to the computer running Expo`.

### Task 2: A static server for the packs (no backend)

**Files:**
- Create: `tools/pack/serve.ts`, `tools/pack/test/serve.test.ts`
- Modify: `tools/pack/package.json` (script `"serve": "node serve.ts"`), root `package.json` (script `"packs:serve": "pnpm --filter @todago/pack-tools serve"`)

**Interfaces:**
- Produces: `startPackServer(root: string, port: number): Promise<{ port: number; close(): Promise<void> }>`. Serves files under `root` with `Access-Control-Allow-Origin: *`, content types for `.json`, `.html`, `.pbf`/`.pmtiles`/`.bin` (`application/octet-stream`); 404 for anything outside `root` or missing. CLI: root `packs/`, port `process.env.PORT ?? 4100`, logs the URL.

- [ ] **Step 1: Write the failing tests:** on port 0 with root `packs/`, `GET /lucena/manifest.json` → 200, JSON with `town: 'lucena'`, header `access-control-allow-origin: *`; `GET /lucena/../../package.json` and `GET /%2e%2e/package.json` → 404; `GET /lucena/nope.json` → 404.
- [ ] **Step 2:** `pnpm --filter @todago/pack-tools exec vitest run test/serve.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement** with `node:http` + `node:fs/promises`; resolve the decoded path and require it to start with `resolve(root) + sep`.
- [ ] **Step 4:** run → PASS; `pnpm --filter @todago/pack-tools typecheck` → 0.
- [ ] **Step 5: Commit** `feat(pack): pnpm packs:serve serves the town pack without the API`.

### Task 3: `@todago/map-page` — Sakto's style and the message protocol

**Files:**
- Create: `packages/map-page/package.json` (name `@todago/map-page`, `type: module`, `exports: { "./protocol": "./src/protocol.ts", "./style": "./src/style.ts" }`, scripts `test`, `typecheck`, `build`; deps `maplibre-gl` 6.22.0, `pmtiles` 4.5.0, `@todago/config` workspace; devDeps `esbuild` 0.28.2, `typescript`, `vitest`), `tsconfig.json` (extends base, `lib: ["ES2022","DOM"]`), `vitest.config.ts`
- Create: `src/categories.ts`, `src/icons.ts`, `src/poi-marker.ts`, `src/style.ts` — ported from Sakto `src/places/categories.ts`, `src/places/glyphs.ts`, `src/map/poi-marker.ts`, `src/map/style.ts` (header comment: "Ported from Sakto"; drop the `Lang` labels if unused; `Theme` = `Mode` from `@todago/config`)
- Create: `src/protocol.ts`
- Test: `packages/map-page/test/style.test.ts`, `test/protocol.test.ts`

**Interfaces:**
- Produces (`style.ts`): `mapStyle(mode: Mode): StyleSpecification` — Sakto's layers; source `town` = `{ type: 'vector', url: 'pmtiles://lucena' }`; `glyphs: 'pack-glyphs://{fontstack}/{range}'`; plus `ROUTE_PAINT(mode)` returning `{ route, routeEdge, alt, altEdge, travelled }` colours from `brand.colors[mode]`.
- Produces (`protocol.ts`):
  - `type LngLat = [number, number]`
  - `interface MapLine { coords: LngLat[]; role: 'route' | 'alt' | 'travelled' }`, `interface MapMarker { point: LngLat; kind: 'pickup' | 'dropoff' | 'trike' | 'me' }`
  - `interface MapViewState { mode: Mode; tilt: boolean; centre: LngLat; lines: MapLine[]; markers: MapMarker[] }`
  - `type HostMsg = { t: 'chunk'; name: string; part: number; parts: number; b64: string } | { t: 'bytes'; name: string; bytes: ArrayBuffer } | { t: 'view'; view: MapViewState }`
  - `type PageMsg = { t: 'ready' } | { t: 'loaded' } | { t: 'press'; point: LngLat } | { t: 'error'; message: string }`
  - `GLYPH_STACKS = ['Noto Sans Regular', 'Noto Sans Medium']`, `GLYPH_RANGES = ['0-255', '256-511', '8192-8447', '8448-8703']`
  - `glyphFile(stack: string, range: string): string` → `glyph-noto-sans-regular-0-255.pbf`
  - `MAP_FILES: string[]` = `['map.pmtiles', ...every glyphFile]`
  - `chunkMessages(name: string, b64: string, size = 512 * 1024): HostMsg[]`
  - `createAssembler(): { add(msg: HostMsg): { name: string; bytes: Uint8Array } | null }` (decodes base64 with `atob`; returns the file when its last part arrives, in any order)
  - `fitKey(view: MapViewState): string` — changes when lines or marker kinds/count change, not when a marker moves
  - `MAP_TILT = { pitch: 55, bearing: -17 }`

- [ ] **Step 1: Write the failing tests.** style: light and dark both have a `fill-extrusion` layer `buildings` with `minzoom: 13`; source url `pmtiles://lucena`; glyphs `pack-glyphs://{fontstack}/{range}`; every `text-font` used is in `GLYPH_STACKS`; light `background` colour ≠ dark. protocol: a 1.3 MB random buffer → base64 → `chunkMessages` (3 parts at 512 KB) → fed to the assembler in reverse order → identical bytes, and `null` until the last part; `glyphFile('Noto Sans Medium','0-255') === 'glyph-noto-sans-medium-0-255.pbf'`; `MAP_FILES.length === 9`; `fitKey` equal after moving a `me` marker, different after adding a line.
- [ ] **Step 2:** `pnpm install` then `pnpm --filter @todago/map-page test` → FAIL (modules missing).
- [ ] **Step 3: Implement** the four ports and `protocol.ts`. The pois layer keeps Sakto's `markerId` icon names; images are painted by the page (Task 4).
- [ ] **Step 4:** test → PASS; typecheck → 0.
- [ ] **Step 5: Commit** `feat(map-page): Sakto's map style and the app↔map message protocol`.

### Task 4: The map page, `map.html`, and the pack's map assets

**Files:**
- Create: `packages/map-page/src/page.ts` (runs in the browser/WebView), `packages/map-page/build.ts` (CLI: writes `packages/map-page/dist/map.html`), `packages/map-page/test/build.test.ts`
- Create: `tools/pack/map-assets.ts`, `tools/pack/test/map-assets.test.ts`; script `"map-assets": "node map-assets.ts"` in `tools/pack/package.json` and root `"pack:map": "pnpm --filter @todago/map-page build && pnpm --filter @todago/pack-tools map-assets"`
- Modify: `apps/api/test/sync/sync.test.ts` (expect `version` read from the manifest file, not `1`)
- Generated, committed: `packs/lucena/map.html`, `packs/lucena/glyph-*.pbf`, `packs/lucena/manifest.json`

**Interfaces:**
- Consumes: Task 3's `protocol.ts`, `mapStyle`, `ROUTE_PAINT`, `drawMarker`/`parseMarkerId`.
- Produces: `buildMapHtml(): Promise<string>` (exported from `build.ts`); `addMapAssets(packDir: string, glyphDir: string, html: string): PackManifest` (writes `map.html` and the 8 glyph files, adds them to `manifest.files` with bytes + sha256, `version + 1`, new `builtAt`, appends the note `"Map page: MapLibre GL JS 6.22.0 + Sakto's style, with Noto Sans glyphs."`).
- Page behaviour (`page.ts`): posts `ready` on start; accepts `chunk` (native, via `window.__todago.receive(msg)`) and `bytes` (web, via `window` `message` events); when every `MAP_FILES` entry is in, adds the `pmtiles` protocol over an in-memory `PMTiles` source keyed `lucena` and a `pack-glyphs` protocol answering from memory (an unknown range answers an empty buffer), creates the map once (`attributionControl: { compact: true }`, opening view = the latest `view`), paints missing POI images with `drawMarker` on `styleimagemissing`, posts `loaded`. `view`: re-creates the style when `mode` changes and re-adds the TODA-GO line source/layers below the first symbol layer; updates the lines GeoJSON; replaces DOM markers (pickup ring, dropoff Arrow Pin from `@todago/config`, trike square in gold, me dot); when `fitKey` changes, `fitBounds` over all points (padding 48, `maxZoom` 16; only a centre → zoom 15); eases pitch/bearing to `MAP_TILT` or flat. Click → posts `press`. Errors → posts `error`. Posting: `window.ReactNativeWebView?.postMessage(JSON.stringify(m))` else `parent.postMessage(m, '*')`.
- `build.ts`: esbuild bundles `maplibre-gl/dist/maplibre-gl-worker.mjs` (format esm, minify) to a string, and `src/page.ts` (format iife, minify, `define: { __WORKER__: JSON.stringify(workerCode) }`; the page calls `setWorkerUrl(URL.createObjectURL(new Blob([__WORKER__], { type: 'text/javascript' })))`); inlines `maplibre-gl/dist/maplibre-gl.css`; full-viewport `#map`, `touch-action: none`, no margins.

- [ ] **Step 1: Write the failing tests.** build: `buildMapHtml()` starts with `<!DOCTYPE html>`, contains `id="map"`, `maplibregl-map` (css), and is under 2.5 MB. map-assets: in a temp copy of a two-file pack (manifest version 1), `addMapAssets` writes `map.html` + 8 glyph files, the manifest lists them with correct sha256, keeps the old entries, and has `version: 2`.
- [ ] **Step 2:** run both packages' tests → FAIL.
- [ ] **Step 3: Implement** `page.ts`, `build.ts`, `map-assets.ts`; fix the sync test.
- [ ] **Step 4:** tests → PASS; `pnpm pack:map` → `packs/lucena/manifest.json` at version 2 with 15 files; `pnpm --filter api exec vitest run test/sync` → PASS. Smoke the page in headless Chromium: serve `packs/` (Task 2), load `map.html`, post the files as `bytes` + a `view`, wait for `loaded`, screenshot shows streets and labels.
- [ ] **Step 5: Commit** `feat(map): MapLibre map page with Sakto's style, shipped in the town pack`.

### Task 5: Web storage for the pack, settings and sign-in

**Files:**
- Create: `apps/mobile/src/lib/storage/text-store.ts` (native: `File(Paths.document, name)`), `text-store.web.ts` (localStorage, key `todago.<name>`); `apps/mobile/src/lib/pack/fs-storage.web.ts` (IndexedDB db `todago-pack`, store `files`, key `<area>/<name>`; `sha256Hex` via `crypto.subtle`, throwing `Error('This browser can't check downloads here. Open it from localhost or https.')` when `crypto.subtle` is missing); `apps/mobile/src/lib/api/secure-tokens.web.ts` (localStorage `todago.tokens`)
- Modify: `apps/mobile/src/lib/prefs.ts` (read/write through text-store, file `prefs.json`; add `mapTilt: boolean` default `false`), `apps/mobile/src/lib/pack/fs-storage.ts` (add `packFileBase64(name: string): Promise<string | null>` reading `live/<name>` with `File.base64()`); web twin `packFileBase64` returns null (the web host reads bytes).
- Test: `apps/mobile/test/prefs.test.ts`

**Interfaces:**
- Produces: `readText(name: string): Promise<string | null>`, `writeText(name: string, text: string): Promise<void>` (both platforms); `Prefs.mapTilt`; `packFileBase64(name)`; `fsPackStorage` and `sha256Hex` on both platforms.

- [ ] **Step 1: Write the failing test:** `prefs.test.ts` mocks `../src/lib/storage/text-store.ts` with an in-memory map (vi.mock); `loadPrefs()` with nothing stored → `mapTilt: false`; `setPrefs({ mapTilt: true })` then `loadPrefs()` → `mapTilt: true` and the stored JSON has it; a corrupt stored file → defaults.
- [ ] **Step 2:** run → FAIL (no text-store / no mapTilt).
- [ ] **Step 3: Implement.** Keep `.web.ts` files free of `expo-file-system` / `expo-secure-store` imports.
- [ ] **Step 4:** test → PASS; mobile suite + typecheck → green.
- [ ] **Step 5: Commit** `feat(mobile): browser storage for the pack, settings and sign-in`.

### Task 6: Admin data kept on the phone

**Files:**
- Create: `apps/mobile/src/lib/saved-data.ts`, `apps/mobile/test/saved-data.test.ts`
- Modify: `apps/mobile/src/app/passenger/index.tsx:32`, `apps/mobile/src/app/driver/index.tsx:42-43` (query functions), `apps/mobile/src/app/_layout.tsx` (after the server answers: `refreshSavedData()`)

**Interfaces:**
- Consumes: Task 5's `readText`/`writeText`; `isDemo()` from `lib/demo/mode.ts`; `ApiFailure` (`code === 'network'` = no connection).
- Produces: `createSavedData(io: { read(n: string): Promise<string | null>; write(n: string, t: string): Promise<void> }, isDemo: () => boolean)` returning `{ cached<T>(name: string, fetch: () => Promise<T>): Promise<T> }`; the app instance `savedData` and helpers `todasQuery = () => savedData.cached('todas.json', api.todas)`, `faresQuery = () => savedData.cached('fares.json', api.fares)`, `refreshSavedData(): Promise<void>` (runs both, swallowing errors).
- `cached` rule: fetch; on success save (unless demo) and return; on a `network` failure return the saved copy when there is one (never in demo), else rethrow; other failures rethrow.

- [ ] **Step 1: Write the failing tests:** saves and returns on success; offline (`new ApiFailure(0,'network')`) returns the saved copy; offline with nothing saved rethrows; in demo it returns the fetch result and saves nothing; in demo offline it rethrows even when a real copy is saved; a 500 rethrows without reading.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3: Implement**, then point both screens' `queryFn`s at `todasQuery` / `faresQuery`.
- [ ] **Step 4:** test → PASS; suite + typecheck green.
- [ ] **Step 5: Commit** `feat(mobile): TODAs and fares are kept on the phone for offline use`.

### Task 7: First open downloads everything (no bundled pack)

**Files:**
- Delete: `apps/mobile/assets/pack/`, `apps/mobile/scripts/bundle-pack.mjs`, `apps/mobile/src/lib/pack/bundled.ts`, `bundled.logic.ts`, `apps/mobile/test/bundled-pack.test.ts`; remove the `bundle:pack` script and the `pak` asset extension in `metro.config.js`
- Modify: `apps/mobile/src/features/intro/wake.logic.ts` (+ `rootScreen`), `apps/mobile/test/wake.test.ts`, `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/features/pack/PackDownload.tsx`, `apps/mobile/src/lib/pack/town-store.ts` (+ `townSize`), `apps/mobile/src/lib/i18n/en.ts`, `fil.ts`

**Interfaces:**
- Produces: `rootScreen(s: { demo: boolean; boot: { hasTown: boolean } | null; step: WakeStep; introDone: boolean }): 'intro' | 'download' | 'app'` — `download` as soon as boot says no town and the intro has played, whatever the server is doing; `intro` while booting or (with a town) while waiting for the server; `app` otherwise, and always `app` in the demo. `townSize(): Promise<number>` (sum of the remote manifest's `bytes`).
- Copy: `pack.body` → "TODA-GO keeps Lucena's map, places, fares and routes on your phone, so it works on a weak signal or none. This one-time download is {size}." / fil: "Itinatabi ng TODA-GO sa phone mo ang mapa, mga lugar, pamasahe at ruta ng Lucena, kaya gumagana kahit mahina o walang signal. Isang beses lang ito, {size}."; new `pack.offline` → "You're offline. Connect to the internet to download Lucena — TODA-GO needs it the first time." / fil: "Offline ka. Kumonekta sa internet para ma-download ang Lucena — kailangan ito ng TODA-GO sa unang bukas."; `pack.failed` → keep. Size shown as `{n} MB` with one decimal from `townSize()`; before it is known, "a few MB" / "ilang MB".

- [ ] **Step 1: Write the failing tests** in `wake.test.ts` for `rootScreen`: no town + intro played + server still asleep → `download`; no town + intro playing → `intro`; town + `idle_waking` → `intro`; town + `done` → `app`; demo → `app`; boot null → `intro`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3: Implement**; `_layout.tsx` drops `installBundledPack` and renders by `rootScreen`. `PackDownload` fetches `townSize()` on mount (failure → shows `pack.offline` + Retry, which re-checks); the download failing with a `TypeError`/network error shows `pack.offline`, other failures `pack.failed`.
- [ ] **Step 4:** suite + typecheck green; `npx expo export --platform android` (from `apps/mobile`) exits 0 with no `.pak` assets.
- [ ] **Step 5: Commit** `feat(mobile): first open downloads Lucena; nothing is bundled any more`.

### Task 8: The map on every screen, with the 3D tilt

**Files:**
- Install: `pnpm --filter mobile exec expo install react-native-webview` (expects 14.0.1)
- Create: `apps/mobile/src/features/map/map-host.logic.ts`, `MapView.web.tsx`, `TiltButton.tsx`; `apps/mobile/test/map-host.test.ts`
- Modify: `apps/mobile/src/features/map/MapView.tsx` (WebView host; same `MapViewProps`), delete the SVG drawing and `roadsInBox`/`fitView` if nothing else uses them (`map.logic.ts` and its tests shrink accordingly); `MapLine`/`MapMarker` re-exported from `@todago/map-page/protocol`; add `"@todago/map-page": "workspace:*"` to mobile deps; i18n `map.tilt` ("3D view" / "3D na tanaw"), `map.flat` ("Flat view" / "Patag na tanaw"), `map.loading` ("Loading the map…" / "Nilo-load ang mapa…").

**Interfaces:**
- Consumes: Tasks 3–5 (`HostMsg`, `PageMsg`, `chunkMessages`, `MAP_FILES`, `MapViewState`, `packFileBase64`, `fsPackStorage.read`, `Prefs.mapTilt`).
- Produces: `viewState(p: { centre: LngLat; lines?: MapLine[]; markers?: MapMarker[] }, mode: Mode, tilt: boolean): MapViewState`; `fileMessages(files: Record<string, string>): HostMsg[]` (every `MAP_FILES` entry chunked; throws `Error('map file missing: <name>')` when one is absent); `injectCall(msg: HostMsg): string` → `window.__todago&&window.__todago.receive(<json>);true;`; `loadMapAssets(): Promise<{ html: string; files: Record<string, string> }>` cached in module scope (native); web: `{ html, bytes: Record<string, ArrayBuffer> }`.
- Native host: `<WebView originWhitelist={['*']} source={{ html }} javaScriptEnabled onMessage>`; on `ready` inject `fileMessages` then the current `view`; inject `view` on every prop/mode/tilt change after `ready`; `press` → `onPress`. Web host: `<iframe srcDoc={html}>`; listen to `message` events whose `source` is the iframe's window; on `ready` post `bytes` messages (copies) then `view`. Both show `map.loading` over the map until `loaded`. `TiltButton` (bottom-right, 44 px, brand surface) toggles `setPrefs({ mapTilt })`, labelled `map.tilt` / `map.flat`.

- [ ] **Step 1: Write the failing tests:** `viewState` fills defaults (`lines: []`, `markers: []`) and passes mode/tilt; `fileMessages` covers all 9 files and throws on a missing one; `injectCall` output ends with `;true;` and round-trips the JSON.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3: Implement** the logic, both hosts and the button.
- [ ] **Step 4:** suite + typecheck green; android export exit 0.
- [ ] **Step 5: Commit** `feat(mobile): Sakto's 3D map on every map screen, in Expo Go and the browser`.

### Task 9: Docs and the end-to-end check

**Files:**
- Modify: `README.md` (how to test locally: `pnpm packs:serve`, `npx expo start` from `apps/mobile`, env vars), `apps/mobile/.env.example` if present (add `EXPO_PUBLIC_PACK_URL`), `docs/decisions/0001-map-file.md` (note: the WebView map ships now; the native test still decides a later swap)

- [ ] **Step 1:** Full check: `pnpm -r test`, `pnpm -r typecheck`, admin build, android export.
- [ ] **Step 2:** Browser end-to-end (headless Chromium, `pnpm packs:serve` + `expo start --web`): first open → intro → download screen with a size → download → app; Try the demo → passenger home shows the MapLibre map (canvas present, no page errors); reload → opens without downloading. With the pack server stopped and storage cleared: the offline message, no app.
- [ ] **Step 3: Commit** `docs: local testing with the pack server; the map ships as a WebView page`.
