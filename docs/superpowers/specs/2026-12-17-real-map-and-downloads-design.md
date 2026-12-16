# Real map, one download, and the demo on the web — design

Date: 2026-12-17. Status: approved by the owner in conversation ("A, now make it").

## Why

The owner tried the phone demo and found it worse than the old app. The biggest visible gap is the map: the old app
showed a full street map (Leaflet + MapTiler tiles), the new one draws grey road lines from the town pack as a
stand-in (decision 0001 never ran). The owner wants:

1. A real map like the old app's, built from **Sakto's map and resources** (its Lucena `map.pmtiles`, its style,
   its fonts, its 3D tilt with raised buildings), so the map never depends on TODA-GO's server.
2. **Option A, internet for the first open only.** With no internet on the first open the app stops on a screen
   that asks for a connection; it downloads everything it needs, then opens and works offline from then on, and
   refreshes itself whenever it is online. No town data is bundled in the app any more.
3. Everything the old app pulled from the server that the phone can keep is downloaded too — the data admins enter:
   TODAs (names, terminals, zones, lines) and the fare settings.
4. The demo works in a web browser too (asked earlier the same day).

## Goals

- The map on every map screen (passenger home, booking, ride, driver home) is MapLibre drawing the pack's
  `map.pmtiles` with Sakto's style (light and dark), place names from fonts in the pack, the route, markers and taps,
  and a tilt button for Sakto's 3D view (pitch 55°, bearing −17°, buildings raised from zoom 13–15). It opens flat;
  the tilt choice is remembered in the phone's settings.
- It runs in **Expo Go** (no custom build) and in the **browser**.
- First open: intro → if no pack is installed, the download screen at once (not after the 60 s server wait). With no
  internet it says so and offers Retry; it never opens the app without a pack.
- The town pack (map, map engine, fonts, roads, places, boundary, fares) downloads from a **pack URL that is not the
  API**: `EXPO_PUBLIC_PACK_URL`; for local testing a tiny static server serves `packs/` (`pnpm packs:serve`, port
  4100). Stage 7 puts the pack on static hosting.
- Admin data (the TODA list with lines, the current fares) is saved on the phone whenever the server answers, and the
  screens read the saved copy when the server can't be reached. The demo never overwrites it.
- In local development both URLs default to the computer running Expo (from Expo's host address), so a phone on the
  same Wi-Fi works with no settings; the old `10.0.2.2` default goes.
- The web build: pack files in IndexedDB, settings and tokens in localStorage, the map in an iframe. Demo mode works
  start to finish in a browser.

## Non-goals

- Offline booking or offline quotes in real mode: real rides still need the server.
- Road blocks, TODA-president voting, and the other old-app features missing from the new app (separate request).
- A fully native map (MapLibre React Native): needs a custom build; Expo Go can't load it. Decision 0001 stays open.
- Changing the admin website's map.

## Approaches considered

1. **MapLibre GL JS in a WebView (native) / iframe (web), files from the pack** — chosen. Same engine and style as
   Sakto, so 3D and the look carry over; works in Expo Go and the browser; one map page serves both.
2. MapLibre React Native — the smoothest map, but no Expo Go and no web; needs the phone test of decision 0001.
3. Online raster tiles like the old app (MapTiler) — needs a key and internet on every screen; not Sakto's map.

## Design

**The map page.** A self-contained HTML page — MapLibre GL JS 6 (with its worker as a blob URL), pmtiles, the
style, and a small page script — built by esbuild into one `map.html` (~1.3 MB) and shipped **in the pack**, so the
map engine is a downloaded resource like the rest. The page knows nothing about where files live: the app sends it
the pack's `map.pmtiles` and the glyph files once (native: base64 in chunks through the WebView bridge; web:
`postMessage` with ArrayBuffers). pmtiles reads from memory; glyphs come through a custom protocol. Messages:

- app → page: `files` (chunks), `view` (centre, lines, markers, theme, tilt, zoom-to-fit), `tilt`.
- page → app: `ready`, `press` (lng/lat), `error`.

Message shapes and the style builder are plain TypeScript, tested in Node. The style is Sakto's `lucenaStyle`
ported to TODA-GO's brand colours where Sakto uses its own route colours (route = brand primary, alternative = muted).

**MapView.** The same props as today (`centre`, `lines`, `markers`, `onPress`, `accessibilityLabel`); the SVG
drawing goes. `MapView.tsx` hosts a `react-native-webview`; `MapView.web.tsx` hosts an iframe. A tilt button sits on
the map (RN, brand-styled).

**The pack.** `tools/pack` gains a `map-assets` build: bundles `map.html`, copies the Noto Sans glyph ranges (from
Sakto, flat names like `glyph-regular-0-255.pbf`), and rewrites `manifest.json` with sizes, hashes and a version bump,
keeping the existing data files. The bundled pack in the app (`assets/pack`, `bundle-pack.mjs`, `bundled*.ts`) goes.

**Storage.** `PackStorage` gets a web implementation over IndexedDB; prefs and tokens get `.web.ts` versions over
localStorage. A small `savedData` store (read/write named JSON) keeps the admin data: `todas.json`, `fares.json`.

**Start-up.** Intro; if no pack, `PackDownload` immediately (it already shows size, progress, retry); offline it
reads "Connect to the internet to download Lucena (about N MB)". The server wake-up keeps running alongside and no
longer delays the download. When the server answers, admin data refreshes if `sync` reports a newer version.

## Left to the builder

Chunk size, page script internals, exact copy, how zoom-to-fit is computed (reuse `fitView`'s idea), and test seams.
