# Stage 6: Demo Mode, Sample Data and Tours Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** both ways into the demo (server demo accounts with a bot driver and nightly reset; the phone-only "Try the demo" with simulated drivers and passengers) and guided tours for passenger, driver and admin.

**Architecture:**
- A new pure package `@todago/demo` holds sample data (TODA lines built from real roads, people, a seeded RNG, past trips), the driving helper and the tour step picker. The API seed and the phone's demo both use it.
- The API adds a seed, protected demo logins, `GET /v1/demo`, the admin's on-screen code, and two sweep steps (bot driver, nightly reset). All are gated on `DEMO_MODE`, and the reset also checks a seed marker.
- The phone gets a `DemoServer` behind a stand-in `fetch` and a stand-in live connection, so every screen runs unchanged. The town pack ships in the app.
- Tours are one picker plus thin overlays: `TourTarget` boxes on the phone, `data-tour` attributes on the site.

**Tech Stack:** as stages 2–5. No new third-party dependency (expo-asset is part of Expo).

**Spec:** `docs/spec/rules.md` §16 (with §12–§15).

## Global Constraints

- Never `git push`. Commit on main. The old repos are read-only, and the old database is never connected to.
- Erasable TypeScript only, `import type` for types. Python file edits use `newline='\n'`.
- Everything demo-only on the server checks `deps.config.demoMode`. A wipe also needs the seed marker, or an empty `accounts` collection.
- Demo logins: `passenger.demo@example.com`, `driver.demo@example.com`, `president.demo@example.com`, `admin.demo@example.com`, password `demo-todago`.
- Timings:
  - Bot: `BOT_AFTER_MS` 20 000; board 10 s after arrive; cash confirmed 5 s after drop-off; GCash confirmed when claimed or after 60 s.
  - Phone demo: accept 6 s; board 4 s; cash 3 s; GCash 2 s after the claim; requests 3 s after going online, then every 20 s; at most 2 open offers.
  - Speed `DEMO_SPEED_MS` 10.
- New phone strings go in both `en.ts` and `fil.ts` (the key-parity test enforces it).
- Files stay under about 300 lines; the demo server is split by concern.

## Review Focus

1. **`DEMO_MODE=true` pointed at a database with real accounts and no seed marker.** Expected: the reset step and the seed script refuse and wipe nothing. Tested in Task 3 and Task 2.
2. **The passenger cancels while the bot is driving to them** (or an admin cancels mid-trip). Expected: the bot run ends, the bot frees its seats and goes offline, and no move is attempted on a final ride. Tested in Task 3.
3. **Two rides booked at once on the demo server, with three bots.** Expected: each ride gets a different bot; a fourth waits until one is free. Tested in Task 3.
4. **Leaving the phone demo while the simulated driver's timers are pending.** Expected: no timer fires after leave, and no demo event reaches the real cache. Tested in Task 4 (`stop()` clears every timer).
5. **A tour step whose target is off-screen or never mounted** (small phone, no offers yet). Expected: it is skipped once a later step shows; the tour never blocks the screen when nothing is visible. Tested in Task 1 (picker) and Task 7.

---

### Task 1: `@todago/demo`: sample TODAs, people, RNG, trips, driving, tour picker

**Files:**
- Create: `packages/demo/{package.json,tsconfig.json,vitest.config.ts}`, `src/index.ts`, `src/rng.ts`, `src/people.ts`, `src/todas.ts`, `src/data/todas.json` (generated), `src/trips.ts`, `src/drive.ts`, `src/tour.ts`, `src/timing.ts`, `scripts/build-todas.ts`, `test/*.test.ts`

**Interfaces (produces):**
- `rng(seed: number): () => number` (mulberry32, [0,1)), `pick<T>(r, list: T[]): T`.
- `SampleToda { key: string; name: string; barangay: string; terminal: LngLat; zoneRadiusM: number; lines: { name: string; isMain: boolean; path: LngLat[]; stops: { name: string; point: LngLat }[] }[] }`; `SAMPLE_TODAS: SampleToda[]` (6).
- `toTodaLines(todas: SampleToda[], idOf: (key: string) => string): TodaLine[]` (core shape for `matchToda`/`driverZone`).
- `PEOPLE: { drivers: Person[]; passengers: Person[] }` with `Person { name, phone, plate?, trikeColor? }`.
- `SampleTrip { kind: 'CLASSIC'|'GROUP'|'SOLO'; partySize; pickup: Place; dropoff: Place; route: LngLat[]; distanceM; fare: FareQuote; requestedAt: Date; finishedAt: Date; status: 'completed'|'cancelled'; todaKey: string; payment: 'cash'|'gcash' }`. `sampleTrips(pack: LoadedPack, todas: SampleToda[], now: Date, opts: { count: number; seed: number; discount?: FareInput['discount'] }): SampleTrip[]`.
- `pathLengthM(path: LngLat[]): number`, `pointAlong(path: LngLat[], metres: number): LngLat` (clamped to the ends), `DEMO_SPEED_MS = 10`.
- `TourStep { id: string; target: string }`, `tourStep<S extends TourStep>(script: S[], from: number, visible: (target: string) => boolean): { step: S; index: number } | null`.
- `timing.ts`: the server bot and the phone demo constants from Global Constraints.

- [ ] **Step 1: Write the build script and run it.** Waypoints per TODA, from real places in `packs/lucena/places.json`:
  - Sampaguita: Grand Central Terminal → Enverga → SM City Lucena Transport Terminal.
  - Narra: Pacific Mall → Saint Ferdinand Cathedral → Quezon Provincial Capitol.
  - Ilang-Ilang: Dalahican Port Bus Terminal → Dalahican → Mayao Crossing → Market View.
  - Molave: Gulang-Gulang → Domoit.
  - Kamagong: Mayao Kanluran Gym → Calmar Land → SM City Lucena.
  - Dama de Noche: Supreme Lucena City Terminal → City Hall Annex → Isabang.
  - Two TODAs get a second, non-main line.
  - Legs are routed with core `legRoute`, joined, then Douglas-Peucker to within 8 m.
  Run: `node packages/demo/scripts/build-todas.ts`. Expected: `src/data/todas.json` written, 6 TODAs, every line ≥ 2 points.
- [ ] **Step 2: Write the failing tests.**
  - `rng.test.ts`: same seed gives the same sequence; values in [0,1).
  - `todas.test.ts`: 6 TODAs; unique names; every stop lies within 60 m of its line; with the real pack, core `matchToda(stop1, lastStop, lines)` gives that TODA as `todaId`.
  - `trips.test.ts`: `count` trips; all `requestedAt` within 30 days before `now`; fare totals equal `quoteFare` of their distance; the same seed gives the same trips.
  - `drive.test.ts`: `pointAlong` at 0 is the start, at the length is the end, past the end is clamped, and halfway along a two-point line is the midpoint.
  - `tour.test.ts`: the first visible step at or after `from` is returned; a missing target is skipped; returns null past the end; returns null when nothing is visible.
  Run: `pnpm --filter @todago/demo test`. Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** the modules above. `pnpm install` links the package.
- [ ] **Step 4:** `pnpm --filter @todago/demo test` and `typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(demo): sample TODAs on real roads, people, trips, driving and the tour picker`.

### Task 2: API: seed, demo logins, protected accounts, admin demo code, seed script

**Files:**
- Create: `apps/api/src/modules/demo/seed.ts` (`seedDemo`, `isDemoSeeded`, `canSeed`), `demo/ids.ts` (fixed ids), `demo/logins.ts`, `demo/demo.routes.ts` (`GET /v1/demo`), `demo/demo-meta.model.ts`, `apps/api/scripts/seed-demo.ts`, `apps/api/test/demo/seed.test.ts`, `test/demo/demo-routes.test.ts`
- Modify: `account.model.ts` (`demo: String|null` = login role; `bot: Boolean`), `me.service.ts` (`account.demo`), `review.routes.ts` and `mfa.routes.ts` (`demo_locked`), `auth.service.ts` (reset refuses demo logins quietly), `mfa.routes.ts` `adminLogin` (`demoCode`), `app.ts`, `package.json` (`seed` script), `packages/contracts` (`DemoOut`, `MeOut.account.demo`, `MfaOut` `demoCode?`), `apps/api/package.json` dep `@todago/demo`

**Interfaces:**
- Produces:
  - `seedDemo(deps: AppDeps): Promise<{ logins: DemoLogin[] }>`.
  - `canSeed(): Promise<boolean>`: true when `DemoMeta` exists or there are no accounts.
  - `demoIds`: `account(key)` and `toda(key)` give a stable `ObjectId` from a sha-1 of the key.
  - `DemoLogin { role: 'passenger'|'driver'|'president'|'admin'; email; password; name }`.
  - `DEMO_TOTP_SECRET` (fixed base32).
- Consumes: `sampleTrips`, `SAMPLE_TODAS`, `PEOPLE`, `rng`; the server pack (`serverPack`); `createAdminAccount`-style hashing (`hashPassword`).

- [ ] **Step 1: Write the failing tests.**
  - The seed makes the 4 logins (each password works at `/v1/auth/login`), 3 bots, 6 TODAs, and history rides for the demo passenger and the demo driver.
  - It also makes 2 pending driver reviews, 2 pending discounts, 3 reports and 2 pending appeals.
  - Seeding twice gives the same ids.
  - `canSeed` is false when a non-demo account exists and no `DemoMeta`.
  - `GET /v1/demo` gives 404 when demo mode is off, and the 4 logins when it's on.
  - Admin suspend, ban, verification decision and discount decision on a demo login answer 403 `demo_locked`. So does removal by a super admin.
  - `forgot-password` for a demo login answers 200 and mails nothing.
  - The demo admin's password answers `mfa: 'verify'` with a `demoCode`, and that code passes `/v1/auth/mfa`. No `demoCode` with demo mode off.
  - `GET /v1/me` for a demo login has `account.demo === true`; for another account, false.
  - Every new route is ruled (the registry check runs).
  Run: `pnpm --filter @todago/api exec vitest run test/demo`. Expected: FAIL.
- [ ] **Step 2: Implement.** The seed inserts directly with fixed ids. The history comes from `sampleTrips` with each trip's `BookingEvent`s (book, accept, arrive, board, drop_off, confirm_paid, or cancel). `scripts/seed-demo.ts` refuses unless `canSeed()` and prints the logins.
- [ ] **Step 3:** run the demo tests, then the whole API suite (`pnpm --filter @todago/api test > ws/api.txt`), including the audit-coverage test. Expected: PASS.
- [ ] **Step 4: Commit** `feat(api): demo seed, demo logins, protected demo accounts and on-screen admin code`.

### Task 3: API: bot driver and nightly reset

**Files:**
- Create: `apps/api/src/modules/demo/bot.ts` (sweep step `demoBot`), `demo/bot-run.model.ts`, `demo/reset.ts` (sweep step `demoReset`), `apps/api/test/demo/bot.test.ts`, `test/demo/reset.test.ts`
- Modify: `deps.ts` (`Realtime.disconnectAll()`), `realtime/socket.ts`, `app.ts` (import the steps), `chat` (an internal `postMessage(deps, bookingId, from, text)` the bot can call, if not already separable)

**Interfaces:**
- `demoBot(deps): Promise<number>` and `demoReset(deps): Promise<number>`, registered in `sweepSteps`. Each returns 0 when `!deps.config.demoMode`.
- `BotRun { bookingId, botId, phase: 'to_pickup'|'at_pickup'|'on_trip'|'paying', path: LngLat[], phaseAt: Date }`.

- [ ] **Step 1: Write the failing tests** (seeded demo DB, `demoMode: true`, moved clock, sweeps run by hand).
  - A passenger books; at +19 s no bot has taken it; at +20 s a bot accepts (`ride:updated` assigned, a greeting message in the chat).
  - Sweeps move the bot's `DriverState.location` toward the pickup.
  - Arrive, board 10 s later, then drop_off at the end of the route; cash is `completed` 5 s later; the bot is offline afterwards, with `capacityUsed` 0.
  - GCash: `paid` by the passenger leads to `completed` on the next sweep.
  - Cancelling mid-approach ends the run, and the bot is offline with no seats held.
  - Two rides at once get two different bots.
  - Demo mode off: the bot does nothing.
  - Reset: at 02:59 Lucena time nothing happens; at 03:00 the DB is reseeded (a visitor-made account is gone; the logins work); a second sweep the same day does nothing.
  - Reset with an empty DB seeds it. A DB with a real account and no marker is left untouched.
  Run: `pnpm --filter @todago/api exec vitest run test/demo`. Expected: FAIL.
- [ ] **Step 2: Implement.**
  - Moves go through `acceptRide` and `transition` with actor `{ kind: 'driver', id: botId }`.
  - Positions go through `recordFix`, so the relay and the live map update.
  - The approach path is `legRoute(pack, start, pickup).coords`; the trip path is `booking.route`.
- [ ] **Step 3:** the demo tests, then the whole API suite to a file. Expected: PASS.
- [ ] **Step 4: Commit** `feat(api): demo bot driver and nightly demo reset`.

### Task 4: Phone demo server: passenger side

**Files:**
- Create: `apps/mobile/src/lib/demo/clock.ts` (`Scheduler` with `after(ms, fn)`, `every`, `stopAll`; a real and a manual one), `demo/state.ts` (in-memory store and the `BookingOut`/`StopOut` builders), `demo/server.ts` (route table `handle(method, path, body)`), `demo/sim-driver.ts`, `demo/seed.ts` (the demo person and history), `demo/fetch.ts` (`demoFetch(server): typeof fetch`), `demo/live.ts` (`connectDemoLive(server, handlers): Live`), `apps/mobile/test/demo-passenger.test.ts`
- Modify: `apps/mobile/package.json` (dep `@todago/demo`)

**Interfaces (produces):**
- `class DemoServer { constructor(o: { role: 'passenger'|'driver'; town: Town; sched: Scheduler; now: () => Date }); handle(method, path, body): Promise<{ status: number; body: unknown }>; on(fn: (event: string, data: unknown) => void): () => void; myPosition(): LngLat; stop(): void }`.
- Routes served: every `createApi` method except auth, appeals and uploads, which answer 403 `demo_only`. Errors match the real codes (`active_ride_exists`, `not_allowed`, `offer_gone`, `chat_closed`, …).
- `DEMO_TOKENS: TokensOut`.

- [ ] **Step 1: Write the failing tests** (manual scheduler, the real Lucena pack from `packs/lucena`, no network).
  - `/v1/me` gives Bea Santos with an approved student discount. History has about 30 rides, all before now.
  - A quote from the demo home to Pacific Mall gives Sampaguita TODA as `todaId`, with a discount on the CLASSIC fare.
  - Booking emits `ride:updated` requested. At +6 s it is assigned, with the driver card and a greeting `chat:message`.
  - Ticks emit `ride:driver_location`, and the distance to the pickup shrinks. Then arrived, on_trip 4 s later, then awaiting_payment at the end of the route. Cash: completed 3 s later. History now includes it.
  - GCash: `paid` leads to completed 2 s later.
  - Cancel while assigned gives cancelled, and no further event after it.
  - Booking twice gives 409 `active_ride_exists`.
  - Sending a message gets one canned reply.
  - Auth routes give 403 `demo_only`.
  - `stop()` with timers pending: advancing the clock emits nothing.
  - Through `demoFetch`, the real `createApi(createSession(memoryTokenStore(DEMO_TOKENS), demoFetch(server), 'demo'))` books and reads the ride (the contract shapes round-trip).
  Run: `pnpm --filter @todago/mobile exec vitest run test/demo-passenger.test.ts`. Expected: FAIL.
- [ ] **Step 2: Implement.** Quotes use core `quoteTrip` and `matchToda`; `allowed` comes from core `allowedEvents`; the simulated driver uses `pointAlong` at 10 m/s with one fix per second.
- [ ] **Step 3:** the test file, then `pnpm --filter @todago/mobile test` and `typecheck`. Expected: PASS.
- [ ] **Step 4: Commit** `feat(mobile): phone demo server, passenger side, with a simulated driver`.

### Task 5: Phone demo server: driver side

**Files:**
- Create: `apps/mobile/src/lib/demo/sim-passengers.ts`, `demo/driver-routes.ts` (online, offers, accept, skip, stops, order, progress, walk-in, earnings, fix), `apps/mobile/test/demo-driver.test.ts`
- Modify: `demo/server.ts`, `demo/seed.ts` (Rico Mendoza, Sampaguita TODA, history)

- [ ] **Step 1: Write the failing tests.**
  - `/v1/driver/state` is offline with 4 seats and the zone at the terminal. Going online leads to a `ride:offer` at +3 s, then another at +23 s. Never more than 2 open; none while offline.
  - Accepting gives assigned with 2 stops, and the trike moves toward the pickup on ticks. `myPosition()` changes.
  - Progress through arrive, board, drop_off and confirm_paid gives completed, and earnings today include its fare.
  - GCash: `claimedAt` is set 2 s after drop-off.
  - A skipped offer is gone and never comes back. Accepting an expired offer gives 409 `offer_gone`. Going offline with an active ride gives 409 `has_active_rides`.
  - Walk-in gives on_trip; ticks grow `meterM`; drop_off prices `quoteFare(WALK_IN, meterM)`.
  - Stop order puts the reordered stop first.
  Run: `pnpm --filter @todago/mobile exec vitest run test/demo-driver.test.ts`. Expected: FAIL.
- [ ] **Step 2: Implement.**
- [ ] **Step 3:** the test file, the mobile suite and typecheck. Expected: PASS.
- [ ] **Step 4: Commit** `feat(mobile): phone demo server, driver side, with simulated passengers and walk-ins`.

### Task 6: Phone wiring: bundled pack, demo mode, entry, banner, pretend position, demo logins

**Files:**
- Create:
  - `apps/mobile/scripts/bundle-pack.mjs`, `assets/pack/*.pak`
  - `src/lib/pack/bundled.ts` (install the bundled copy), `src/lib/demo/mode.ts` (`enterDemo(role)`, `leaveDemo()`, `isDemo()`, `useDemo()`, `demoServer()`)
  - `src/features/demo/DemoBanner.tsx`, `features/demo/TryDemo.tsx` (role chooser), `features/demo/DemoLogins.tsx`, `src/lib/pretend.logic.ts`
  - `test/bundled-pack.test.ts`, `test/demo-mode.test.ts`, `test/pretend.test.ts`
- Modify: `lib/app.ts` (session on a switchable fetch and a store that doesn't save in demo), `lib/live/LiveProvider.tsx` (demo live when in demo), `lib/location.ts` and `features/driver/useFixSender.ts` (pretend position), `app/_layout.tsx` (install the bundled pack; "Try the demo while you wait"; the banner), `app/welcome.tsx`, `app/login.tsx`, `metro.config.js` (`pak` asset), `lib/i18n/{en,fil}.ts`, `lib/errors.ts` (`demo_only`), `package.json` (`bundle:pack`)

**Interfaces:**
- `switchFetch(real: typeof fetch, demo: () => typeof fetch | null): typeof fetch`.
- `demoAwareStore(real: TokenStore, demo: () => boolean): TokenStore`.
- `pretendPoint(o: { real: LngLat | null; inLucena: (p: LngLat) => boolean; demo: 'phone' | 'server' | null; fallback: LngLat }): LngLat | null`.
- `bundledMatches(manifest, files: Record<string, Uint8Array>, sha: (b) => Promise<string>): Promise<boolean>`.

- [ ] **Step 1: Write the failing tests.**
  - `bundled-pack.test.ts`: the `.pak` files in `assets/pack` match the sha256 and bytes in `packs/lucena/manifest.json`, and `map.pmtiles` is not bundled.
  - `demo-mode.test.ts`:
    - `switchFetch` routes to the demo fetch only while it returns one.
    - `demoAwareStore` never saves while in demo, and passes through otherwise.
    - After `leaveDemo()`, the server's timers are stopped.
  - `pretend.test.ts`:
    - With no demo, the real point is returned.
    - Phone demo always gives the fallback.
    - Server demo gives the real point when it's in Lucena, and the fallback when it's outside or null.
  Run: `pnpm --filter @todago/mobile exec vitest run test/bundled-pack.test.ts test/demo-mode.test.ts test/pretend.test.ts`. Expected: FAIL.
- [ ] **Step 2: Implement.** Run `pnpm --filter @todago/mobile bundle:pack`.
- [ ] **Step 3:** the mobile suite, typecheck and `pnpm --filter @todago/mobile exec expo export --platform android --output-dir <ws>/export`. Expected: PASS, and the bundle includes the `.pak` assets.
- [ ] **Step 4: Commit** `feat(mobile): try the demo with the bundled town pack, demo banner, pretend position and demo logins`.

### Task 7: Phone tours

**Files:**
- Create: `apps/mobile/src/features/tour/{tour.store.ts,TourTarget.tsx,TourOverlay.tsx,scripts.ts}`, `apps/mobile/test/tour.test.ts`
- Modify: the passenger home, `QuoteSheet`, the ride screen and parts, the driver home and cards, the driver tabs (earnings button), `Settings.tsx` ("How TODA-GO works"), `app/welcome.tsx` (offered once), `lib/prefs.ts` (`tourOffered`, `toursSeen`), `features/demo` (start the tour on entry), `app/_layout.tsx` (overlay), i18n

**Interfaces:**
- `PHONE_TOURS: Record<'passenger'|'driver', { id: string; target: string; text: I18nKey }[]>`.
- Store: `startTour(name)`, `endTour(seen: boolean)`, `next()`, `register(target, box | null)`, `useTour()`.

- [ ] **Step 1: Write the failing tests.**
  - Every script's `text` key exists in `en` and `fil`.
  - Every script `target` appears as `TourTarget id="…"` in some file under `src/` (a source scan). That is the "targets exist on the screens" check.
  - Store: start, register two boxes, `next()` moves past the shown step, unregistering a box hides its step, and `endTour(true)` marks the tour seen in prefs.
  - Entering the demo starts the tour only when it isn't already seen.
  Run: `pnpm --filter @todago/mobile exec vitest run test/tour.test.ts`. Expected: FAIL.
- [ ] **Step 2: Implement.** The overlay draws 4 dim rectangles around the box plus a card with Next and Skip (each with an accessibility label). Boxes come from `measureInWindow` on layout and every 500 ms while a tour runs. The driver status card shows the zone's TODA name.
- [ ] **Step 3:** the mobile suite, typecheck and the android export. Expected: PASS.
- [ ] **Step 4: Commit** `feat(mobile): guided tours for passenger and driver`.

### Task 8: Admin: demo logins, on-screen code, tour

**Files:**
- Create: `apps/admin/src/features/tour/{tour.logic.ts,TourOverlay.tsx,script.ts}`, `apps/admin/test/demo-tour.test.tsx`
- Modify: `apps/admin/src/pages/Login.tsx` (logins from `GET /v1/demo`, the code after the password), `lib/api/client.ts` (`demo()`), `app/Shell.tsx` ("How TODA-GO works", offered once after first sign-in), pages with `data-tour` (Dashboard, LiveMap, Verifications, Todas, Fares, Audit), `apps/admin/package.json` (dep `@todago/demo`)

**Interfaces:** `ADMIN_TOUR: { id; target; path; text }[]`. The overlay waits up to 2 s for `[data-tour="…"]` on the step's page, then skips the step.

- [ ] **Step 1: Write the failing tests.**
  - Sign-in shows the demo logins when `api.demo()` answers, and "Use" fills the fields. Nothing shows when it fails.
  - After the password, a `demoCode` is shown and prefilled.
  - The tour is offered once after sign-in (a localStorage flag). Starting it shows step 1 on the dashboard. Next goes to `/live`. A step whose target is missing is skipped after 2 s (fake timers). Skip ends it.
  - Each `ADMIN_TOUR` target exists as `data-tour="…"` in `src/` (a source scan).
  Run: `pnpm --filter @todago/admin exec vitest run test/demo-tour.test.tsx`. Expected: FAIL.
- [ ] **Step 2: Implement.**
- [ ] **Step 3:** the admin suite, typecheck and build. Expected: PASS.
- [ ] **Step 4: Commit** `feat(admin): demo logins, on-screen demo code and the admin tour`.

### Task 9: Docs, Maestro and the full check

**Files:** `README.md` (the demo section: seed, `DEMO_MODE`, logins, reset), `apps/mobile/.maestro/demo-passenger.yaml`, `apps/mobile/.maestro/demo-driver.yaml`, `apps/mobile/.maestro/README.md`

- [ ] **Step 1:** write the flows (Try the demo, then Passenger, Skip tour, Where to, book, wait for Done; and Driver, go online, accept, the four buttons) and the README section.
- [ ] **Step 2:** run each package's tests one at a time, `pnpm -r typecheck`, the admin build and the android export, with output to files. Expected: all PASS.
- [ ] **Step 3: Commit** `docs: demo mode, seed and tours; Maestro demo flows`.
