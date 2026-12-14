# TODA-GO stages 0–1: monorepo, brand tokens, core rules — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a new TODA-GO monorepo whose three empty apps build from one command and share the locked brand tokens, plus a fully tested `packages/core` (fares, TODA matching, ride lifecycle, dispatch, offline routing) that later stages build on.

**Architecture:**
- pnpm workspaces + Turborepo.
- `packages/core` is pure TypeScript with no I/O, consumed as source by the API, the admin and the app.
- `packages/config` holds the shared tsconfig and the brand tokens (plus a Tailwind preset that both the admin and NativeWind use).
- Routing and search are ported unchanged from Sakto, so the phone and the server compute identical routes.

**Tech Stack:**
- Node 24, pnpm 10 via corepack, Turborepo 2, TypeScript 6.0.3 strict, Vitest 3.2.7
- API: Express 5 + supertest
- Admin: Vite 8 + React 19 + Tailwind 4
- Mobile: Expo (latest stable SDK) + NativeWind
- Search: minisearch 7.2.0

**Spec:** `docs/superpowers/specs/2026-12-14-todago-rules.md`. Design: `docs/rebuild-plan/index.html`.

## Global Constraints

- **Repo:** `C:\Users\sinum\Desktop\Projects\toda-go\todago\`, a new git repo.
  - Commit locally only. **Never `git push`**: the user pushes.
  - Never modify anything under `toda-go/Backend`, `toda-go/Frontend` or `toda-go/WebAdmin`.
- **Points:** `LngLat = [lng, lat]`. Metres internally, km into fares, whole pesos out.
- **Core:**
  - TypeScript `strict: true`, `noUncheckedIndexedAccess: true`.
  - No runtime dependencies except `minisearch`.
  - No Node or browser APIs, so it runs in Hermes, the browser and Node.
- **Imports inside core:** relative with a `.ts` extension, like Sakto (`allowImportingTsExtensions`, `moduleResolution: "bundler"`, `noEmit`). Packages export source: `"exports": { ".": "./src/index.ts" }`.
- **Versions:** pin exact (no `^`). Turborepo and Expo take the latest stable at install time, pinned exact.
- **Commits:** every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Old code:** values marked (kept) in the spec come from the old backend. Do not copy old code. Ported code comes only from Sakto at `C:\Users\sinum\Desktop\Projects\Sakto` (commit f5d18fe).

## Review Focus

1. **A GROUP fare with a discount** must discount only the holder's share, never the whole group. The test is in Task 7 (`group discount applies to one share`).
2. **A distance that is NaN, Infinity or negative** from a failed route must return `invalid_distance`, never ₱NaN. The test is in Task 7 (`rejects non-finite distance`).
3. **A TODA whose lines array has an empty or 1-point line** must not crash matching, and must not match through that line. The test is in Task 9 (`ignores degenerate lines`).
4. **Bearings across north (350° vs 10°)** must count as 20° apart, or heading checks wrongly reject northbound trips. The test is in Task 6 (`angleDiff wraps around north`).
5. **A driver whose `lastSeenAt` is in the future** (phone clock skew) must still count as fresh, not stale or crash. The test is in Task 10 (`future lastSeen counts as fresh`).

---

## File structure

```
todago/
├─ package.json            root scripts: build, test, typecheck, lint (turbo)
├─ pnpm-workspace.yaml     apps/*, packages/*
├─ turbo.json
├─ .npmrc                  node-linker=hoisted (Expo/Metro needs it)
├─ .gitignore  .nvmrc (24)  README.md
├─ .github/workflows/ci.yml
├─ docs/  spec + this plan (copied in Task 1), decisions/0001-map-file.md (Task 12)
├─ packages/
│  ├─ config/  tsconfig.base.json, src/brand.ts, src/contrast.ts, tailwind-preset.js, test/
│  └─ core/
│     ├─ src/index.ts              public exports only
│     ├─ src/geo/                  distance.ts, bearing.ts, boundary.ts (Sakto)
│     ├─ src/fare/                 types.ts, defaults.ts, quote.ts
│     ├─ src/lifecycle/            lifecycle.ts
│     ├─ src/toda/                 types.ts, match.ts, driver-zone.ts
│     ├─ src/dispatch/             dispatch.ts
│     ├─ src/routing/              graph-format, astar, snap, names, options (Sakto)
│     ├─ src/search/               places.ts, result.ts; src/places/categories.ts (Sakto)
│     ├─ src/trip/                 quote-trip.ts
│     └─ test/                     one *.test.ts per module, fixtures/
├─ tools/pack/                     Sakto's pack builder (build-lucena.ts …)
├─ packs/lucena/                   built pack (committed, ~2.9 MB)
├─ apps/api/     src/app.ts, src/server.ts, test/health.test.ts
├─ apps/admin/   Vite app, src/main.tsx, src/App.tsx (logo + tokens)
└─ apps/mobile/  Expo app, app/index.tsx (logo + tokens)
spikes/pmtiles-rn/  (outside the repo, throwaway; Task 12)
```

---

### Task 1: Monorepo skeleton with CI

**Files:**
- Create: `todago/package.json`, `pnpm-workspace.yaml`, `turbo.json`, `.npmrc`, `.nvmrc`, `.gitignore`, `README.md`, `.github/workflows/ci.yml`
- Create: `packages/config/package.json`, `packages/config/tsconfig.base.json`
- Create: `packages/core/package.json`, `packages/core/tsconfig.json`, `packages/core/vitest.config.ts`, `packages/core/src/index.ts`, `packages/core/test/smoke.test.ts`
- Copy: `toda-go/docs/superpowers/specs/2026-12-14-todago-rules.md` → `todago/docs/spec/rules.md`; this plan → `todago/docs/plans/`

**Interfaces:**
- Produces:
  - Root scripts `pnpm build`, `pnpm test`, `pnpm typecheck`, each `turbo run <task>`.
  - Package names `@todago/config` and `@todago/core`.
  - `packages/config/tsconfig.base.json`, which every package extends.

- [ ] **Step 1:** Run `corepack enable` and `git init todago`, and write the root files.
  - `pnpm-workspace.yaml` lists `apps/*` and `packages/*`.
  - `turbo.json` defines:
    - `build` (dependsOn `^build`, outputs `dist/**`)
    - `test` (dependsOn `^build`)
    - `typecheck`
    - `dev` (cache false, persistent)
  - `.gitignore`: `node_modules`, `dist`, `.turbo`, `.expo`, `*.log`, `.env*` except `!.env.example`, `android/`, `ios/`.
  - Root `package.json`: `"packageManager": "pnpm@<installed 10.x>"`, `"engines": { "node": ">=24" }`.
- [ ] **Step 2:** Write `tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`, `target ES2022`, `module ESNext`, `moduleResolution bundler`, `allowImportingTsExtensions`, `noEmit`, `skipLibCheck`, `verbatimModuleSyntax`.
- [ ] **Step 3:** Write the core smoke test `test/smoke.test.ts`:

```ts
import { expect, test } from 'vitest'
import { CORE_VERSION } from '../src/index.ts'
test('core loads', () => expect(CORE_VERSION).toBe('0.1.0'))
```

- [ ] **Step 4:** Run `pnpm install && pnpm test`. Expected: FAIL, `CORE_VERSION` is not exported.
- [ ] **Step 5:** In `src/index.ts`, add `export const CORE_VERSION = '0.1.0'`. Give `packages/core/package.json` the scripts `test: vitest run` and `typecheck: tsc -p .`.
- [ ] **Step 6:** Run `pnpm test && pnpm typecheck`. Expected: 1 test passed, no type errors.
- [ ] **Step 7:** Write `ci.yml`:
  - Triggers: push and pull_request.
  - Runner: ubuntu-latest, Node 24, `corepack enable`.
  - Steps: `pnpm install --frozen-lockfile`, then `pnpm typecheck`, `pnpm test`, `pnpm build`.

  Write a `README.md` covering: what TODA-GO is, the folder map, and the commands.
- [ ] **Step 8:** Copy the spec and this plan into `docs/`, then commit with the message `chore: monorepo skeleton, CI, spec and plan`.

---

### Task 2: Brand tokens and Tailwind preset (`@todago/config`)

**Files:**
- Create: `packages/config/src/brand.ts`, `src/contrast.ts`, `src/index.ts`, `tailwind-preset.js`, `test/brand.test.ts`, `vitest.config.ts`

**Interfaces:**
- Produces:
  - `type Mode = 'light' | 'dark'`
  - `type ColorToken = 'bg'|'surface'|'ink'|'muted'|'line'|'primary'|'onPrimary'|'accent'|'accentText'|'error'|'gold'`
  - `const brand: { colors: Record<Mode, Record<ColorToken, string>>; fonts: { display: 'Montserrat'; body: 'Inter' }; scale: { heading: 28; section: 20; body: 16; caption: 13 } }`
  - `contrastRatio(fg: string, bg: string): number` (WCAG 2.x relative luminance)
  - `tailwind-preset.js` exports `{ theme: { extend: { colors, fontFamily, fontSize } } }`. Its colors map each token to `rgb(var(--color-<token>) / <alpha-value>)`, and it adds `cssVars(mode): Record<string,string>`. Light and dark switch by CSS variables on the web, and through NativeWind's `vars()` on the phone.

- [ ] **Step 1: Write the failing tests** in `test/brand.test.ts`:

```ts
const TEXT = ['ink','muted','primary','accentText','error'] as const
for (const mode of ['light','dark'] as const)
  for (const fg of TEXT) for (const bg of ['bg','surface'] as const)
    test(`${mode} ${fg} on ${bg} ≥ 4.5`, () =>
      expect(contrastRatio(brand.colors[mode][fg], brand.colors[mode][bg])).toBeGreaterThanOrEqual(4.5))
test('onPrimary on primary ≥ 4.5 both modes', …)
test('contrastRatio black on white is 21', () => expect(contrastRatio('#000000','#ffffff')).toBeCloseTo(21, 1))
test('logo red is kept as accent', () => expect(brand.colors.light.accent).toBe('#da2d2f'))
test('preset exposes every token', () => expect(Object.keys(preset.theme.extend.colors).sort()).toEqual([...all 11 tokens].sort()))
```

- [ ] **Step 2:** Run `pnpm --filter @todago/config test`. Expected: FAIL (module not found).
- [ ] **Step 3:** Implement `brand.ts` with the hex values from spec §7 verbatim, plus `contrast.ts` and the preset.
- [ ] **Step 4:** Run the tests. Expected: 24 passed.
- [ ] **Step 5:** Commit with the message `feat(config): brand tokens, contrast check, tailwind preset`.

---

### Task 3: API skeleton with /health

**Files:**
- Create: `apps/api/package.json`, `tsconfig.json`, `src/app.ts`, `src/server.ts`, `test/health.test.ts`, `.env.example`

**Interfaces:**
- Produces:
  - `createApp(): express.Express`, with no listening, so tests can mount it.
  - `GET /health` → 200 `{ ok: true, service: 'todago-api', core: CORE_VERSION }`. The Render pinger and the app's wake-on-open call this path.
- Consumes: `CORE_VERSION` from `@todago/core`.

- [ ] **Step 1: Write the failing test.** Use supertest on `createApp()`:
  - `GET /health` returns 200 with body `{ ok: true, service: 'todago-api', core: '0.1.0' }`.
  - `GET /nope` returns 404 JSON `{ error: 'not_found' }`.
- [ ] **Step 2:** Run `pnpm --filter @todago/api test`. Expected: FAIL.
- [ ] **Step 3:** Implement with Express 5:
  - a JSON 404 fallback
  - `server.ts` listens on `process.env.PORT ?? 4000`
  - `dev` runs `tsx watch src/server.ts`
  - `build` runs `tsup src/server.ts --format esm --target node24 --noExternal @todago/core`, so the source package gets bundled
  - `start` runs `node dist/server.js`

  `.env.example` lists `PORT`, `MONGODB_URI`, `BREVO_API_KEY`, `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME=TODA-GO`, each with a one-line comment.
- [ ] **Step 4:** Run the tests, then `pnpm --filter @todago/api build && node apps/api/dist/server.js`, then `curl localhost:4000/health`. Expected: 2 passed, and the curl prints the JSON.
- [ ] **Step 5:** Commit with the message `feat(api): express 5 skeleton with /health`.

---

### Task 4: Admin skeleton (Vite + React + Tailwind 4, branded)

**Files:**
- Create: `apps/admin/` (Vite React-TS template, trimmed), `src/App.tsx`, `src/Logo.tsx`, `src/index.css`, `test/app.test.tsx`

**Interfaces:**
- Consumes: `brand` and `tailwind-preset.js` from `@todago/config`.
- Produces: `<Logo size={number} mode="light"|"dark" />`. This is the Arrow Pin SVG, with colors from the spec §7 tokens. Later admin and mobile screens reuse the same path data.

Arrow Pin, viewBox `0 0 100 120`:
- left half: `M50 4C26.8 4 8 22.8 8 46C8 76 50 116 50 116Z`, filled with primary
- right half: `M50 4C73.2 4 92 22.8 92 46C92 76 50 116 50 116Z`, filled with accent
- arrow: `polygon 50,24 72,72 50,60 28,72`, filled with bg

Move these path strings into `packages/config/src/logo.ts` as `ARROW_PIN = { viewBox, left, right, arrow }`, so admin and mobile share them.

- [ ] **Step 1: Write the failing test.** Use Vitest + @testing-library/react with jsdom. Rendering `<App/>` shows the heading "TODA-GO Admin" and an `svg[aria-label="TODA-GO"]`, and the SVG contains a path whose `d` equals `ARROW_PIN.left`.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement:
  - `index.css` uses `@import "tailwindcss"` plus `@config` pointing at the preset.
  - `:root` and `.dark` CSS variables come from `cssVars('light'|'dark')`.
  - Fonts load from Google Fonts: Montserrat 700/800, Inter 400/500/600.
  - The page is a centred logo, the wordmark, and "Coming in stage 5".
- [ ] **Step 4:** Run `pnpm --filter @todago/admin test && pnpm --filter @todago/admin build`. Expected: the test passes and `dist/` is built.
- [ ] **Step 5:** Commit with the message `feat(admin): branded vite skeleton`.

---

### Task 5: Mobile skeleton (Expo + NativeWind, branded)

**Files:**
- Create: `apps/mobile/` via `pnpm create expo-app apps/mobile --template default` (latest stable SDK, Expo Router), trimmed to `app/_layout.tsx` and `app/index.tsx`
- Create: `apps/mobile/tailwind.config.js`, `global.css`, `metro.config.js`, `babel.config.js`, `components/Logo.tsx`

**Interfaces:**
- Consumes: `ARROW_PIN`, `brand` and the preset from `@todago/config`, and `CORE_VERSION` from `@todago/core`. Importing core proves Metro resolves workspace source.

- [ ] **Step 1:** Scaffold the app, then add `nativewind`, `react-native-svg` and `tailwindcss` at the versions the NativeWind install guide gives for this SDK. `metro.config.js` uses `withNativeWind` and sets `watchFolders` to the repo root.
- [ ] **Step 2:** Build `app/index.tsx`:
  - the logo via react-native-svg
  - "TODA-GO" in `font-display` (load Montserrat and Inter with `@expo-google-fonts/*`)
  - a caption showing `core ${CORE_VERSION}`
  - `bg-bg` / `text-ink` classes, with dark mode following the system
- [ ] **Step 3:** Run `pnpm --filter @todago/mobile typecheck`, then `npx expo-doctor` in `apps/mobile`, then `npx expo export --platform android` in `apps/mobile`. Expected: no type errors, doctor checks pass (or only warnings unrelated to this setup), and the export finishes, which proves Metro bundles the workspace packages.
- [ ] **Step 4:** Ask the user to open the app with Expo Go (`pnpm --filter @todago/mobile start`) and confirm the logo and fonts show in light and dark. Record their answer in the commit body.
- [ ] **Step 5:** Commit with the message `feat(mobile): branded expo skeleton with nativewind`. Stage 0 is done when `pnpm build && pnpm test && pnpm typecheck` passes at the root.

---

### Task 6: Geo helpers (core)

**Files:**
- Create: `packages/core/src/geo/distance.ts` (copy Sakto `src/geo/distance.ts` verbatim), `src/geo/boundary.ts` (copy Sakto), `src/geo/bearing.ts`, `src/geo/types.ts`, `test/geo.test.ts`

**Interfaces:**
- Produces:
  - `type LngLat = [number, number]`
  - `haversineM(lon1, lat1, lon2, lat2): number`
  - `distM(a: LngLat, b: LngLat): number`, which wraps haversineM
  - `lineLengthM(line: LngLat[]): number`
  - `distanceToLineM(p: LngLat, line: LngLat[]): number`
  - `bearingDeg(a: LngLat, b: LngLat): number`, in [0, 360)
  - `angleDiffDeg(a: number, b: number): number`, in [0, 180]
  - `pointInBoundary`, `assembleRings`, `Ring` (from Sakto)

- [ ] **Step 1: Write the failing tests:**

```ts
test('bearing due east ≈ 90', () => expect(bearingDeg([121.60,13.93],[121.61,13.93])).toBeCloseTo(90, 0))
test('bearing due north = 0', () => expect(bearingDeg([121.6,13.93],[121.6,13.94])).toBeCloseTo(0, 5))
test('angleDiff wraps around north', () => expect(angleDiffDeg(350, 10)).toBe(20))
test('angleDiff max 180', () => expect(angleDiffDeg(0, 180)).toBe(180))
test('0.001° lng at Lucena ≈ 108 m', () => expect(distM([121.600,13.93],[121.601,13.93])).toBeCloseTo(108, 0))
test('distance to empty line is Infinity', () => expect(distanceToLineM([121.6,13.93], [])).toBe(Infinity))
```

  Also copy Sakto's existing tests for `distance` and `boundary` (`tests/geo/*`) into `test/`.
- [ ] **Step 2:** Run `pnpm --filter @todago/core test`. Expected: FAIL.
- [ ] **Step 3:** Copy the Sakto files and implement `bearing.ts` (standard initial-bearing formula; `angleDiffDeg = 180 - |(|a-b| % 360) - 180|`). Export them from `index.ts`.
- [ ] **Step 4:** Run the tests. Expected: all pass.
- [ ] **Step 5:** Commit with the message `feat(core): geo helpers (Sakto distance + bearing)`.

---

### Task 7: Fares

**Files:**
- Create: `packages/core/src/fare/types.ts`, `defaults.ts`, `quote.ts`, `test/fare.test.ts`

**Interfaces:**
- Produces:
  - `type BookingType = 'CLASSIC' | 'GROUP' | 'SOLO' | 'WALK_IN'`
  - `type DiscountKind = 'senior' | 'pwd' | 'student'`
  - `interface FareRule { baseKm: number; baseFare: number; addlPerKm: number; chargeMode: 'per_passenger' | 'per_trip'; shortKm?: number; shortFare?: number }`
  - `interface FareConfig { regular: FareRule; special: FareRule; discounts: { enabled: boolean; percent: number; appliesTo: DiscountKind[] } }`
  - `const DEFAULT_FARE_CONFIG: FareConfig`, with the values from spec §2
  - `interface FareInput { bookingType: BookingType; distanceKm: number; partySize?: number; discount?: { kind: DiscountKind; approved: boolean; validUntil: Date } | null; now: Date }`
  - `type FareQuote = { rule: 'regular'|'special'; bookingType; distanceKm; billableExtraKm; partySize; perPassenger; subtotal; discountPct; discountAmount; total }`
  - `quoteFare(input: FareInput, cfg?: FareConfig): { ok: true; quote: FareQuote } | { ok: false; error: 'invalid_distance' | 'invalid_party_size' }`

- [ ] **Step 1: Write the failing tests.** One `test` per row of the spec §2 worked-examples table, with names matching the rows, plus:

```ts
test('group discount applies to one share', () => {
  const r = quoteFare({ bookingType:'GROUP', distanceKm:2.5, partySize:3, discount:{kind:'student',approved:true,validUntil:tomorrow}, now })
  expect(r).toMatchObject({ ok:true, quote:{ perPassenger:25, subtotal:75, discountAmount:5, total:70 } })
})
test('rejects non-finite distance', () => for (const d of [NaN, Infinity, -1, 0]) expect(quoteFare({bookingType:'CLASSIC', distanceKm:d, now})).toEqual({ok:false, error:'invalid_distance'}))
test('rejects group of 1 and of 6', …'invalid_party_size')
test('unapproved discount is ignored', …total 25 for CLASSIC 3 km)
test('discounts disabled in config are ignored', …)
test('walk-in uses regular rule', () => expect(quote WALK_IN 3 km).toMatchObject({rule:'regular', total:25}))
```

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement `quoteFare` per spec §2:
  - SOLO uses `special`; everything else uses `regular`.
  - The SOLO short rule applies first.
  - `perPassenger` is the rule's fare. `subtotal` is perPassenger × partySize for per_passenger, otherwise the fare.
  - The discount comes off one share: perPassenger for per_passenger, the trip fare for per_trip.
  - All amounts are whole pesos.
- [ ] **Step 4:** Run the tests. Expected: all pass.
- [ ] **Step 5:** Commit with the message `feat(core): fare quotes with expiry-checked, per-share discount`.

---

### Task 8: Ride lifecycle

**Files:**
- Create: `packages/core/src/lifecycle/lifecycle.ts`, `test/lifecycle.test.ts`

**Interfaces:**
- Produces:
  - `type RideStatus = 'requested'|'assigned'|'arrived'|'on_trip'|'awaiting_payment'|'completed'|'expired'|'cancelled'`
  - `type RideEvent = 'accept'|'arrive'|'board'|'drop_off'|'confirm_paid'|'expire'|'cancel'`
  - `type Actor = 'passenger'|'driver'|'admin'|'system'`
  - `FINAL_STATUSES: readonly RideStatus[]`
  - `nextStatus(from: RideStatus, event: RideEvent, actor: Actor, reason?: string): { ok: true; to: RideStatus } | { ok: false; error: 'not_allowed'|'wrong_actor'|'reason_required' }`
  - `allowedEvents(from: RideStatus, actor: Actor): RideEvent[]`, used later to decide which buttons each screen shows

- [ ] **Step 1: Write the failing tests:**
  - A table-driven test over every row of spec §4: each allowed (from, event, actor) gives the spec's `to`.
  - An exhaustive loop over all 8×7×4 combinations: anything not in the table returns `not_allowed` or `wrong_actor`. `wrong_actor` is correct exactly when the (from, event) pair exists for some other actor.
  - `cancel` with `''` or whitespace returns `reason_required`.
  - Every final status gives `allowedEvents(...) = []` for every actor.
  - `allowedEvents('assigned','driver')` equals `['arrive','cancel']`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement as one `const TRANSITIONS` table (from → event → { to, actors }). `nextStatus` and `allowedEvents` both read it.
- [ ] **Step 4:** Run the tests. Expected: all pass.
- [ ] **Step 5:** Commit with the message `feat(core): single-status ride lifecycle table`.

---

### Task 9: TODA matching and driver zone

**Files:**
- Create: `packages/core/src/toda/types.ts`, `match.ts`, `driver-zone.ts`, `test/toda.test.ts`, `test/fixtures/todas.ts`

**Interfaces:**
- Consumes: `distM`, `distanceToLineM`, `bearingDeg`, `angleDiffDeg` (Task 6).
- Produces:
  - `interface TodaLine { id: string; active: boolean; terminal: LngLat; radiusMeters: number; lines: LngLat[][]; stops: LngLat[] }` (stops = final destinations and served destinations)
  - `type Zone = 'INTODA'|'NEARTODA'|'FAR'`
  - `matchToda(pickup: LngLat, dest: LngLat, todas: TodaLine[]): { todaId: string|null; candidateIds: string[]; zone: Zone }`
  - `driverZone(pos: LngLat, todas: TodaLine[]): string | null` (nearest terminal within `radiusMeters || 100`)
  - `MATCH = { PICKUP_ROUTE_M: 300, DEST_ROUTE_M: 250, DEST_STOP_M: 200, STOP_ANY_DIRECTION_M: 50, FORWARD_MAX_DEG: 90, INTODA_M: 100, NEARTODA_M: 300, DRIVER_ZONE_DEFAULT_M: 100 }`

**Fixture** (all distances verified with the spec's formulas):
- Toda `A`:
  - terminal `[121.6000, 13.9300]`
  - one line running east, `[121.6000 + 0.001*i, 13.9300]` for i = 0..20
  - stops `[[121.6200, 13.9300], [121.6100, 13.9330]]` (the second is a served stop 334 m north of the line)
- Toda `B`: same line shape, terminal `[121.6100, 13.9300]`.

- [ ] **Step 1: Write the failing tests.** Toda A alone unless noted.

| Test | pickup | dest | Expect |
|---|---|---|---|
| in TODA | [121.6002,13.9300] (22 m from terminal) | [121.6150,13.9310] (111 m off line) | todaId A, INTODA |
| near TODA | [121.6020,13.9300] (216 m) | same | A, NEARTODA |
| on line but far from terminal | [121.6100,13.9300] (1 079 m) | same | A, FAR |
| pickup off line | [121.6050,13.9340] (445 m off) | same | null, [], FAR |
| forward served stop | in-TODA pickup | [121.6110,13.9343] (478 m off line, 180 m from stop, 53° from line heading) | A |
| backward served stop | in-TODA pickup | [121.6090,13.9343] (127° off) | null |
| very close stop, any direction | in-TODA pickup | [121.6097,13.9327] (46 m from stop, 300 m off line) | A |
| closest terminal wins | [121.6098,13.9300], todas [A,B] | [121.6150,13.9310] | todaId B, candidateIds [B, A] |
| inactive skipped | A with active=false | in-TODA trip | null |
| ignores degenerate lines | A with lines [[], [[121.6,13.93]]] | in-TODA trip | null, no throw |
| driverZone default radius | [121.6005,13.9300] (54 m) | | 'A' |
| driverZone outside | [121.6020,13.9300] (216 m), radiusMeters 0 | | null |
| driverZone custom radius | same pos, radiusMeters 250 | | 'A' |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement per spec §3:
  - Usable lines have ≥ 2 points; a TODA with none is skipped.
  - "Main line direction at the stop" = the bearing between the points before and after the main-line vertex closest to the stop.
  - Sort and choose zone exactly as the spec says.
- [ ] **Step 4:** Run the tests. Expected: all pass.
- [ ] **Step 5:** Commit with the message `feat(core): TODA matching and server-side driver zone`.

---

### Task 10: Dispatch filters and offer phase

**Files:**
- Create: `packages/core/src/dispatch/dispatch.ts`, `test/dispatch.test.ts`

**Interfaces:**
- Consumes: `distM`, `bearingDeg`, `angleDiffDeg`; `BookingType`; `Zone`.
- Produces:
  - `interface DriverState { id: string; online: boolean; banned: boolean; lastSeenAt: Date; pos: LngLat; capacityTotal: 4|6; capacityUsed: number; lockedSolo: boolean; zoneTodaId: string|null; nextDropoff: LngLat|null }`
  - `interface RideRequest { bookingType: BookingType; partySize: number; pickup: LngLat; dest: LngLat; todaId: string|null; zone: Zone; requestedAt: Date }`
  - `seatsNeeded(ride: RideRequest, driver: DriverState): number`
  - `eligibleDrivers(ride: RideRequest, drivers: DriverState[], now: Date): DriverState[]` (sorted nearest first)
  - `offerPhase(ride: RideRequest, now: Date): 'toda_members'|'everyone'|'expire'`
  - `offerTargets(ride: RideRequest, drivers: DriverState[], now: Date): DriverState[]` (eligible, then filtered by phase; `[]` when expired)
  - `DISPATCH = { TODA_WINDOW_MS: 45_000, EXPIRE_MS: 300_000, DRIVER_STALE_MS: 60_000, NEAR_PICKUP_M: 3_000, HEADING_MAX_DEG: 90 }`

- [ ] **Step 1: Write the failing tests.**
  - Base ride: CLASSIC, pickup `[121.6002,13.9300]`, dest `[121.6150,13.9310]`, todaId 'A', zone INTODA.
  - Base driver: online, fresh, 500 m east of pickup (`[121.6048,13.9300]`), 4 seats, 0 used.

  Tests:
  - The base driver is eligible.
  - Each single failure excludes the driver: offline; banned; lockedSolo; last seen 61 s ago; 3.1 km away (`[121.6290,13.9300]`); 4 of 4 seats used.
  - `future lastSeen counts as fresh`: lastSeenAt = now + 5 s gives eligible.
  - GROUP of 3 on a driver with 2 used and capacity 4 is excluded; with capacity 6 it's eligible.
  - SOLO needs capacityUsed 0, and seatsNeeded = capacityTotal.
  - Heading: a driver with `nextDropoff` west (`[121.5900,13.9300]`) is excluded for the eastbound ride. With `nextDropoff` east (`[121.6300,13.9305]`) the driver is included.
  - Sorting: drivers at 900 m and 300 m come back as [300 m, 900 m].
  - `offerPhase`: at 10 s, INTODA with a TODA gives toda_members. At 10 s, FAR gives everyone. At 45 s, INTODA gives everyone. At 300 s, expire.
  - `offerTargets` at 10 s returns only drivers with `zoneTodaId === 'A'`. At 50 s it returns all eligible. At 301 s it returns `[]`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement per spec §5. Freshness is `now - lastSeenAt < DRIVER_STALE_MS`, so a negative age counts as fresh.
- [ ] **Step 4:** Run the tests. Expected: all pass.
- [ ] **Step 5:** Commit with the message `feat(core): dispatch eligibility and TODA-first offer window`.

---

### Task 11: Offline routing, place search and trip quote (Sakto port)

**Files:**
- Copy verbatim from Sakto into `packages/core/src/`:
  - `routing/graph-format.ts`, `astar.ts`, `snap.ts`, `names.ts`, `options.ts`
  - `search/places.ts`, `search/result.ts`
  - `places/categories.ts`
- Copy Sakto's tests: `tests/routing/*` (with `fixtures.ts`), `tests/search/*`, `tests/pack/osm-to-graph.test.ts`, `tests/pack/overpass.test.ts`, `tests/pack/lucena-pack.test.ts` → `packages/core/test/`
- Copy `scripts/pack/*` → `todago/tools/pack/`. Copy `public/packs/lucena/*` → `todago/packs/lucena/` and `data/cache/*` → `todago/tools/pack/cache/`.
- Create: `packages/core/src/trip/quote-trip.ts`, `test/quote-trip.test.ts`

**Interfaces:**
- Consumes: `quoteFare`, `FareInput`, `FareQuote` (Task 7); Sakto's `route`, `snap`, `snapPickup`, `buildSnapIndex`, `decodeGraph`, `Graph`.
- Produces:
  - `interface LoadedPack { graph: Graph; snapIndex: SnapIndex }`
  - `loadPack(roadsBin: ArrayBuffer): LoadedPack`
  - `quoteTrip(pack: LoadedPack, from: LngLat, to: LngLat, fare: Omit<FareInput,'distanceKm'>): { ok: true; route: Route; quote: FareQuote } | { ok: false; error: 'no_road_near_pickup'|'no_road_near_dest'|'no_route'|'invalid_distance'|'invalid_party_size' }`
  - Re-export `buildSearch` and `Place` from `index.ts`.

- [ ] **Step 1:** Copy the files. Fix only import paths. Add `minisearch@7.2.0` to core. In the builder, change Sakto's output path `public/packs` to `../../packs` and its cache path to `tools/pack/cache`. In the pack test, set `DIR` to `../../packs/lucena`.
- [ ] **Step 2:** Run `pnpm --filter @todago/core test`. Expected: all ported Sakto tests pass unchanged, including `Lucena pack`, which now finds `packs/lucena/manifest.json`.
- [ ] **Step 3: Write the failing tests** in `test/quote-trip.test.ts`, using the real pack:
  - **Real trip:** from `[121.6172,13.9318]` (centre) to SM City Lucena, taking its coordinates from `places.json` by name lookup in the test. Expect `ok`; `route.distanceM` greater than the straight-line distance and less than 3× it; `quote.distanceKm` equal to `route.distanceM / 1000`; and `quote.total` equal to `quoteFare(...)` for that distance.
  - **Sea point:** to `[121.70,13.80]` in Tayabas Bay. Expect `no_road_near_dest`. If that point snaps to a road, move it further out to sea and note the new coordinates in the test.
  - **Bad fare input:** GROUP with partySize 9. Expect `invalid_party_size`.
- [ ] **Step 4:** Run the tests. Expected: FAIL.
- [ ] **Step 5:** Implement `loadPack` and `quoteTrip`: `snapPickup` for the start, `snap` for the end, `route`, then `quoteFare`.
- [ ] **Step 6:** Run the tests. Expected: all pass.
- [ ] **Step 7:** Add `"pack:lucena": "node tools/pack/build-lucena.ts"` to the root `package.json`, and add a `tools/pack/README.md` noting the source as Sakto f5d18fe. Commit with the message `feat(core): port Sakto routing, search and pack; add quoteTrip`.

---

### Task 12: Spike: can MapLibre React Native read the local map file?

Throwaway. No tests. It lives outside the repo at `C:\Users\sinum\Desktop\Projects\toda-go\spikes\pmtiles-rn\`. Only the decision record is committed.

**Files:**
- Create: `todago/docs/decisions/0001-map-file.md`

- [ ] **Step 1:** Run `npx create-expo-app spikes/pmtiles-rn` and add `@maplibre/maplibre-react-native`. It needs a dev build, not Expo Go: run `npx expo prebuild && npx expo run:android` with the user's phone connected by USB debugging. Ask the user to connect it.
- [ ] **Step 2:** On first launch, copy `packs/lucena/map.pmtiles` (bundled as an asset) to `FileSystem.documentDirectory`. Render a map whose style has a vector source `url: "pmtiles://" + fileUri`, using Sakto's map style layers (`src/map/` in Sakto) trimmed to roads and water. Centre it on `[121.6172, 13.9318]`.
- [ ] **Step 3:** Ask the user to switch to airplane mode and reopen the app. **Pass:** Lucena roads draw offline, and pan and zoom feel smooth.
- [ ] **Step 4 (only if Step 3 fails):** Convert with `pmtiles convert map.pmtiles map.mbtiles`, use `mbtiles://` + the file path, and repeat Step 3.
- [ ] **Step 5:** Write `0001-map-file.md`:
  - which format worked
  - the library version and phone model
  - the file size
  - a screenshot path, if the user provides one

  Commit with the message `docs: decision 0001 map file format for the phone`. Stage 1 is done when Tasks 6–11 pass in CI and this decision is recorded.

---

## Self-review notes

- **Spec coverage:**
  - §2 → Task 7
  - §3 → Task 9
  - §4 → Task 8
  - §5 → Task 10
  - §6 → Tasks 11 and 12
  - §7 → Tasks 2, 4 and 5
  - §8 → `.env.example` (Task 3); the services themselves are wired in stage 2
  - §9 → Task 1
- **Deferred by the spec:** the trike colour-day filter (stage 3) and `packages/contracts` (stage 2).
- **Type names used across tasks:** `LngLat`, `BookingType`, `FareInput`, `FareQuote`, `Zone`, `TodaLine`, `DriverState`, `RideRequest`, `LoadedPack`.
