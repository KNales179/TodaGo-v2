# 0001 — Map file format on the phone

**Status:** pending. This waits for a test on a real Android phone, which was deferred on 2026-12-14.

**Update 2026-12-17:** the app no longer waits on this. The map ships as Sakto's MapLibre GL JS page (`map.html` in the
town pack) inside a WebView, reading `map.pmtiles` from memory, which works in Expo Go and the browser. This test now
only decides whether a later build swaps in the native MapLibre React Native for smoother panning.

## Question

Can MapLibre React Native draw Lucena's map from the town pack's local `map.pmtiles` file, fully offline? If not, the pack ships the map as MBTiles instead. This decides what `tools/pack` builds and what the app downloads on first open (stage 4).

## How to run the test (about 30 minutes)

1. Turn on USB debugging on the phone and connect it to the PC.
2. Outside this repo, create a throwaway app:
   - `npx create-expo-app spikes/pmtiles-rn`
   - `npx expo install @maplibre/maplibre-react-native expo-file-system expo-asset`
3. Bundle `packs/lucena/map.pmtiles` as an asset. On first launch, copy it to the app's document folder.
4. Render a map whose style has one vector source, `url: "pmtiles://" + <file uri>`, with road and water layers. Centre it on `[121.6172, 13.9318]` at zoom 14.
5. Run `npx expo prebuild && npx expo run:android`. Expo Go cannot load MapLibre; it needs this development build.
6. Switch the phone to airplane mode and reopen the app.
   - **Pass:** Lucena's roads draw, and panning and zooming are smooth.
7. Only if step 6 fails: run `pmtiles convert map.pmtiles map.mbtiles`, point the source at `mbtiles://` + the file path, and repeat step 6.

## Result

To fill in after the test:

- Format that works:
- Library version:
- Phone model:
- Map file size:
- Notes:
