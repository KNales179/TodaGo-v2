# Lucena town pack builder

Ported from Sakto (commit f5d18fe, `scripts/pack/`). It builds `packs/lucena/` from OpenStreetMap:

- road graph (`roads.bin`)
- road names
- places
- the city boundary
- the map file (`map.pmtiles`)
- a `manifest.json` with each file's size and sha256

Run it from the repo root with `pnpm pack:lucena`. Overpass answers are cached in `tools/pack/cache/`; delete them to refresh. The go-pmtiles tool downloads into `tools/pack/bin/`, which git ignores.

The pack's `fares.json` is Sakto's city ordinance table. It's kept so the builder runs unchanged. TODA-GO's fares come from `@todago/core` (`DEFAULT_FARE_CONFIG`) and the admin, not from this file.
