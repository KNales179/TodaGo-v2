# TODA-GO

Tricycle ride-hailing for Lucena City's TODAs: a passenger and driver app, an API, and an admin website. This is the rebuild, made to demo, with sample data and guided tours. The original 2025 repos are kept unchanged as a keepsake.

## Folders

| Path | What it is |
|---|---|
| `apps/api` | Express 5 API |
| `apps/admin` | Admin website (Vite + React + Tailwind) |
| `apps/mobile` | Passenger and driver app (Expo + NativeWind) |
| `packages/core` | Shared rules: fares, TODA matching, ride lifecycle, dispatch, offline routing |
| `packages/config` | Shared TypeScript settings and the brand (colors, fonts, logo) |
| `tools/pack` | Builds the Lucena town pack from OpenStreetMap |
| `packs/lucena` | The built town pack |
| `docs` | Rules spec, plans, decisions |

## Commands

Needs Node 24 and pnpm 10.

```
pnpm install
pnpm test        # every package's tests
pnpm typecheck
pnpm build
pnpm dev         # run apps in watch mode
```
