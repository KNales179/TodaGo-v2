# TODA-GO stage 3: rides end to end (API) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `apps/api` runs a whole ride: server quote, booking, TODA-first dispatch, atomic accept, stops, walk-ins, payment, chat, notifications, reports, appeals and ratings, with socket events at each step and a sweep that moves rides on with the clock.

**Architecture:**
- Each feature is a folder in `apps/api/src/modules/` (routes, service, model). Rules come from `packages/core`; the API adds ownership, storage, timing and events.
- Every ride status change goes through `transition()`; every seat change is a conditional `$inc` on `DriverState`. No MongoDB transactions (the test database is a single node): each multi-step change is ordered so a lost race undoes its own first step.
- Time-driven work (offer phases, expiry, stale drivers, discount expiry) is one `runSweep(deps)` function, run every 5 s by the server and called directly by tests with a moved clock.

**Tech Stack:** as stage 2 (Node 24 type stripping, Express 5.3.0, Mongoose 9.13.4, Zod 4.6.7, jose 6.3.1, Socket.IO 4.8.4; Vitest 3.2.7, supertest, mongodb-memory-server 12.0.0 pinned to MongoDB 7.0.24, socket.io-client 4.8.4). No new dependencies: Expo push and Cloudinary are called with `fetch` and `node:crypto`.

**Spec:** `docs/spec/rules.md` §13 (and §2–§5 for the rules core applies, §12 for the API shape).

## Global Constraints

- **Repo:** `C:\Users\sinum\Desktop\Projects\toda-go\todago\`. Commit locally on `main`. **Never `git push`**: the user pushes. Never modify `toda-go/Backend`, `toda-go/Frontend` or `toda-go/WebAdmin`.
- **Node type stripping:** erasable syntax only (no `enum`, no parameter properties, no `namespace`); type-only imports use `import type`; imports use `.ts` extensions.
- **Core:** no Node or browser APIs.
- **Routes:** every route through the registry with a rule; bodies validated with a Zod schema from `packages/contracts`; responses are fixed `…Out` shapes; errors `{ error, …extra }`.
- **Ownership** is checked in services; someone else's record answers `not_found`, never `forbidden`.
- **Business refusals** use their own codes (`driver_unverified`, `schedule_closed`, `wrong_actor` …), never `forbidden`/`unauthenticated`, which mean "the rule refused you" (Task 13 makes the role matrix check this).
- **Time** comes from `deps.now()` only. Lucena time is UTC+8.
- **Money** is whole pesos (spec §1); totals are read from `fare.total`, never recomputed.
- **Commits:** every message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Files:** no file over about 300 lines.
- **Test command (whole task):** `pnpm --filter @todago/api test` (plus `pnpm --filter @todago/core test` / `@todago/contracts` when a task touches them) and `pnpm -r typecheck`.

## Review Focus

1. **Two drivers accept the same ride at the same instant.** Exactly one gets it; the other gets `offer_gone` and their `capacityUsed` is unchanged. Test: Task 6, `parallel accepts: one winner, the loser keeps their seats`.
2. **One driver accepts two rides at once with seats for only one.** One fails with `no_seats`; `capacityUsed` never exceeds `capacityTotal`. Test: Task 6, `one driver's parallel accepts never overbook`.
3. **A passenger double-taps Book.** One booking; the second answers `quote_used`. Test: Task 5, `the same quote twice books once`.
4. **The passenger cancels while a driver accepts.** Whichever wins, `capacityUsed` equals the seats of the driver's active rides and the loser gets `conflict`/`offer_gone`. Test: Task 6, `cancel racing accept leaves seats consistent`.
5. **A walk-in's GPS jumps 2 km in 3 s.** The jump adds nothing to the meter, and the fare stays the base fare. Test: Task 9, `a GPS jump adds nothing to the meter`.

---

### Task 1: Trike colour-day schedule

**Files:**
- Create: `packages/core/src/schedule/schedule.ts`, `packages/core/test/schedule/schedule.test.ts`
- Modify: `packages/core/src/index.ts`
- Create: `packages/contracts/src/schedule.ts`; Modify: `packages/contracts/src/index.ts`
- Create: `apps/api/src/modules/schedule/schedule.model.ts`, `schedule.routes.ts`
- Modify: `apps/api/src/app.ts` (register), `apps/api/src/modules/todas/todas.service.ts` (`todaPack` adds `schedule`)
- Test: `apps/api/test/schedule/schedule.test.ts`

**Interfaces:**
- Produces (core): `type SegmentAllowed = 'none' | 'yellow' | 'green' | 'both'`; `interface ScheduleSegment { start: string; end: string; allowed: SegmentAllowed }`; `type WeekDay = 'monday' | … | 'sunday'`; `interface Schedule { days: Record<WeekDay, ScheduleSegment[]> }`; `scheduleAllows(schedule: Schedule | null, trikeColor: string, at: Date): boolean`; `LUCENA_UTC_OFFSET_MIN = 480`; `lucenaDay(at: Date): string` (`YYYY-MM-DD` in Lucena time).
- Produces (contracts): `ScheduleBody` (`HH:mm` with `end` allowing `24:00`, `start < end`), `ScheduleOut`.
- Produces (api): `currentSchedule(): Promise<Schedule | null>` in `schedule.model.ts`.

- [ ] **Step 1: Write the failing core tests** (`schedule.test.ts`), using `at = new Date('2026-12-14T00:30:00Z')` (Monday 08:30 Lucena):
  - `no schedule allows everyone` → `scheduleAllows(null, 'yellow', at)` true.
  - `an uncovered time allows everyone`: Monday `[{start:'10:00',end:'12:00',allowed:'none'}]` → true at 08:30.
  - `both and none`: covering segment `both` → true for `'Green'`; `none` → false for `'yellow'`.
  - `colour must match, trimmed and lowercased`: `yellow` segment → `' Yellow '` true, `'green'` false, `'blue'` false.
  - `segments use Lucena time and end is exclusive`: segment `08:30–09:00 none` blocks at 08:30, `07:00–08:30 none` does not; Sunday 23:30 UTC is Monday 07:30 Lucena; `end: '24:00'` covers 23:59.
  - `lucenaDay` of `2026-12-14T16:30:00Z` is `2026-12-15`.
- [ ] **Step 2: Run** `pnpm --filter @todago/core test -- schedule` — Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `schedule.ts`: shift `at` by +480 min, read UTC day and minutes; parse `HH:mm` to minutes. Export from `index.ts`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Write the failing API tests** (`test/schedule/schedule.test.ts`):
  - `admin replaces the schedule and it is audited`: `PUT /v1/admin/schedule` → 200 `{ schedule }`; `AuditLog` row `schedule.updated`; `GET /v1/admin/schedule` returns it.
  - `a bad segment is refused`: `start '25:00'` and `start >= end` → 400 `validation_failed`.
  - `the TODA pack carries the schedule and its version goes up`: version before `PUT` < version after; `GET /v1/todas/pack` body has `schedule` (null before any save).
- [ ] **Step 6: Run** `pnpm --filter @todago/api test -- schedule` — Expected: FAIL (404).
- [ ] **Step 7: Implement** model (`ScheduleConfig`, `key: 'global'` unique, `days`), routes (`['admin']`), `bump(TODA_PACK_KEY)` on save, `schedule` in `todaPack`.
- [ ] **Step 8: Run** core, contracts and api tests — Expected: PASS.
- [ ] **Step 9: Commit** `feat: trike colour-day schedule in core, API and TODA pack`.

### Task 2: Notifications and push

**Files:**
- Create: `apps/api/src/modules/notifications/notification.model.ts`, `notify.ts`, `push.ts`, `notifications.routes.ts`
- Create: `packages/contracts/src/notifications.ts`
- Modify: `apps/api/src/deps.ts` (`push`, `Realtime.isConnected`), `apps/api/src/realtime/socket.ts`, `apps/api/src/server.ts` (Expo sender), `apps/api/src/app.ts`, `apps/api/test/helpers/deps.ts` (memory push), `apps/api/src/modules/accounts/account.model.ts` (`pushTokens: string[]`)
- Test: `apps/api/test/notifications/notifications.test.ts`

**Interfaces:**
- Produces: `interface PushSender { send(tokens: string[], msg: { title: string; body: string; data?: Record<string, unknown> }): Promise<void> }`; `expoPush(fetchImpl?)`, `memoryPush()` (with `.sent[]`); `AppDeps.push: PushSender`; `Realtime.isConnected(id: string): boolean`.
- Produces: `type NotificationKind = 'ride_accepted' | 'driver_arrived' | 'ride_cancelled' | 'ride_expired' | 'payment_claimed' | 'report_closed' | 'appeal_decided' | 'discount_decided' | 'verification_decided' | 'discount_expired'`; `notify(deps, accountId: string, kind, data: Record<string, unknown>): Promise<void>` (titles/bodies from one table in `notify.ts`); `pushOnly(deps, accountId, msg)` for offers.
- Produces (contracts): `PushTokenBody` (`/^ExponentPushToken\[.+\]$/`), `ReadBody { ids?: ObjectId[] }`, `NotificationOut`.

- [ ] **Step 1: Write the failing tests:**
  - `notify stores, emits and pushes when offline`: with a fake `realtime` (records emits, `isConnected` false) → `Notification` row, `notification` emit, one `memoryPush.sent`.
  - `no push when the socket is live`: `isConnected` true → no push.
  - `a push failure never fails notify`: a sender that throws → `notify` resolves.
  - `list and read`: three notifications → `GET /v1/notifications` `{ items (newest first, max 50), unread: 3 }`; `POST /v1/notifications/read { ids: [one] }` → unread 2; `{}` → 0; another account's ids are not touched.
  - `push tokens: at most 5, newest kept, delete removes`; a bad token → 400.
  - `the discount and verification decisions notify` (existing review routes now call `notify`).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.** `expoPush` POSTs `[{ to, title, body, data, sound: 'default' }]` to `https://exp.host/--/api/v2/push/send`. `socket.ts` tracks connected account ids (count per id). Wire `notify` into `review.routes.ts` decisions.
- [ ] **Step 4: Run** api tests and typecheck — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): notifications with socket events and Expo push`.

### Task 3: Server town pack and quotes

**Files:**
- Create: `apps/api/src/lib/town-pack.ts`
- Create: `apps/api/src/modules/quotes/quote.model.ts`, `quotes.service.ts`, `quotes.routes.ts`
- Create: `packages/contracts/src/rides.ts` (quote part; later tasks add to it)
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/test/quotes/quotes.test.ts`, helper `apps/api/test/helpers/places.ts` (Lucena points by name from `packs/lucena/places.json`, like core's `load-lucena.ts`)

**Interfaces:**
- Produces: `serverPack(packsDir: string): LoadedPack | null` (loads once per dir, cached); `todaLines(): Promise<TodaLine[]>` cached by TODA pack version (in `todas.service.ts`).
- Produces (contracts): `PlaceSchema = { point: LngLatSchema, label: string 1–120 }`; `QuoteBody { pickup, dropoff, bookingType: 'CLASSIC'|'GROUP'|'SOLO', partySize? }`; `QuoteOut { quoteId, expiresAt, faresVersion, todaId, zone, options: { index, distanceM, via, coords, fare: FareQuote }[] }`.
- Produces: `Quote` model `{ passengerId, pickup, dropoff, bookingType, partySize, options, faresVersion, todaId, zone, expiresAt (TTL), usedAt }`; `QUOTE_TTL_MS = 600_000`.

- [ ] **Step 1: Write the failing tests:**
  - `a quote between two Lucena places`: 200, `options[0].fare.total` equals core `quoteTrip` on the same pack and points, `expiresAt` = now + 10 min.
  - `the passenger's approved, unexpired discount is applied; an expired one is not`.
  - `the TODA and zone come from matchToda` (seed a TODA whose terminal is the pickup and main line runs to the drop-off → `zone: 'INTODA'`, `todaId` set).
  - `outside Lucena → 422 outside`; `GROUP of 6 → 400 invalid_party_size` (`QuoteBody.partySize` is any int 1–9, so core makes the call).
  - `no pack → 503 pack_missing` (`packsDir` pointing at an empty temp dir).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.** Errors map: `outside|no_road|no_route` → 422, `invalid_party_size|invalid_distance` → 400.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): server quotes from the town pack with TODA matching`.

### Task 4: Driver live state

**Files:**
- Create: `apps/api/src/modules/drivers/driver-state.model.ts`, `drivers.service.ts`, `drivers.routes.ts`
- Modify: `apps/api/src/realtime/socket.ts` (`driver:location` handler calls the service), `apps/api/src/deps.ts` (none if the handler gets `deps`), `packages/contracts/src/rides.ts` (`OnlineBody`, `FixBody { point, accuracyM 0–5000 }`, `DriverStateOut`)
- Test: `apps/api/test/drivers/drivers.test.ts`

**Interfaces:**
- Produces: `DriverStateModel` `{ driverId (unique), online, lastSeenAt, location: Point (2dsphere), accuracyM, zoneTodaId, capacityTotal, capacityUsed (default 0), soloBookingId, stopOrder: string[], lastFix }`; `ensureDriverState(driverId): Promise<DriverStateDoc>` (capacityTotal from profile); `setOnline(deps, driverId, online): Promise<DriverStateOut>`; `recordFix(deps, driverId, fix: { point, accuracyM }): Promise<{ accepted: boolean }>`; `fixHooks: ((deps, driverId, fix, prev) => Promise<void>)[]` (Tasks 7 and 9 register relay and meter here); `ACTIVE_STATUSES = ['assigned','arrived','on_trip','awaiting_payment']` lives in `bookings/booking.model.ts` (Task 5) — this task checks active rides through a function `hasActiveRides(driverId)` that Task 5 fills (start it returning false).

- [ ] **Step 1: Write the failing tests:**
  - `an unverified driver cannot go online` → 403 `driver_unverified`.
  - `the schedule can close going online` → 403 `schedule_closed` (schedule `none` all Monday).
  - `online then offline` → `{ online: true, capacityTotal: 4, capacityUsed: 0 }`.
  - `a fix sets position and zone` (driver 50 m from a TODA terminal → `zoneTodaId`; 2 km away → null), by REST `POST /v1/driver/location` and by socket `driver:location` (ack `{ ok: true }`).
  - `fixes under 1 s apart are ignored` (`accepted: false`, position unchanged).
  - `a passenger cannot send driver:location` (ack `{ error: 'forbidden' }`).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.** Verification = `DriverProfile.verification.status === 'approved'`. Schedule via core `scheduleAllows(await currentSchedule(), profile.trikeColor, now)`. Zone via core `driverZone(point, await todaLines())`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): driver online state, fixes and server-computed zone`.

### Task 5: Bookings and transition()

**Files:**
- Create: `apps/api/src/modules/bookings/booking.model.ts`, `transition.ts`, `booking-out.ts`, `bookings.service.ts`, `bookings.routes.ts`, `admin-bookings.routes.ts`
- Modify: `packages/contracts/src/rides.ts` (`BookBody`, `CancelBody { reason 1–300 }`, `BookingOut`, `BookingEventOut`), `apps/api/src/modules/drivers/drivers.service.ts` (`hasActiveRides`)
- Test: `apps/api/test/bookings/bookings.test.ts`, `apps/api/test/bookings/transition.test.ts`, helper `apps/api/test/helpers/rides.ts` (`quoteAndBook(t, passenger, opts)`, `onlineDriver(t, at)`)

**Interfaces:**
- Produces: `Booking` model (spec §13 fields) and `BookingEvent` model; `ACTIVE_STATUSES`; `type ActorRef = { kind: Actor; id: string | null }`.
- Produces: `transition(deps, bookingId: string, event: RideEvent, actor: ActorRef, reason?: string, extra?: { set?: Record<string, unknown> }): Promise<BookingDoc>`. Steps: load (`not_found`), ownership (passenger → `passengerId`, driver → `driverId`; else `not_found`), core `nextStatus`, conditional `findOneAndUpdate({ _id, status: from }, { status: to, …extra.set, finishedAt if final })` (`conflict` when null), then `afterTransition` hooks (seats, stops, notifications), `BookingEvent`, `ride:updated` to both sides.
- Produces: `afterTransition: ((deps, before: BookingDoc, after: BookingDoc, event) => Promise<void>)[]` — Task 6 registers seat release, Task 7 stops, Task 2's `notify` is called here for `ride_cancelled`/`ride_expired`/`driver_arrived`.
- Produces: `bookingOut(b: BookingDoc, viewer: { kind: 'passenger' | 'driver' | 'admin' }): Promise<BookingOut>` with `allowed` from core `allowedEvents`.
- Produces: `createBooking(deps, passengerId, body): Promise<BookingDoc>`; `dispatchHooks.onCreated: ((deps, b) => Promise<void>)[]` (Task 6 registers offering).

- [ ] **Step 1: Write the failing tests:**
  - `book from a quote`: 201, `status: 'requested'`, `fare` equals the quote option's, `faresVersion` saved, `allowed` for the passenger is `['cancel']`.
  - `the same quote twice books once` → second 409 `quote_used`; parallel (`Promise.all`) → exactly one 201.
  - `someone else's quote → 404`; `an expired quote → 409 quote_expired` (clock + 10 min 1 ms).
  - `expectTotal mismatch → 409 fare_changed with the quote`.
  - `one active ride per passenger → 409 active_ride_exists`.
  - `book is rate limited` (with `rateLimit: true`: 11th in 10 min → 429).
  - transition table through the service: `cancel needs a reason` (400), `a passenger can't board` (403 `wrong_actor`), `another passenger's ride → 404`, `cancelled is final` (409 `not_allowed`), `a stale status loses with conflict` (two parallel cancels: one 200, one 409), each move writes one `BookingEvent`.
  - `reads`: `GET /v1/bookings/active`, `GET /v1/bookings/:id` (owner 200, stranger 404, admin 200), `history` pages of 20 newest first with `before`.
  - `admin cancel is audited`; `GET /v1/admin/bookings/:id/events` lists moves in order.
  - `ride:updated reaches the passenger` (fake realtime records `emitToAccount`).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** as the Interfaces say. Booking rate limit reuses `limiter` from `auth.routes.ts` keyed by account id.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): bookings with one transition service and an event log`.

### Task 6: Dispatch, accept and the sweep

**Files:**
- Create: `apps/api/src/modules/dispatch/dispatch.service.ts`, `accept.ts`, `dispatch.routes.ts`, `apps/api/src/lib/sweep.ts`
- Modify: `packages/contracts/src/rides.ts` (`OfferOut`), `apps/api/src/app.ts`
- Test: `apps/api/test/dispatch/dispatch.test.ts`, `apps/api/test/dispatch/accept-races.test.ts`

**Interfaces:**
- Produces: `offerRide(deps, b: BookingDoc): Promise<string[]>` (new driver ids offered); `coreDriverStates(nearPoint: LngLat, now): Promise<DriverState[]>` (`$near` 3 km, online; `nextDropoff` from Task 7's `nextDropoffFor`, start with first undone drop-off of active rides); `acceptRide(deps, bookingId, driverId): Promise<BookingDoc>`; `reserveSeats(driverId, seats, solo: boolean, bookingId): Promise<boolean>`; `releaseSeats(driverId, seats, bookingId): Promise<void>`; `seatsFor(b, capacityTotal): number` (core `seatsNeeded`).
- Produces: `runSweep(deps): Promise<{ offered: number; expired: number; offline: number }>` in `lib/sweep.ts`; `sweepSteps: ((deps) => Promise<Record<string, number>>)[]` so Task 12 adds discount expiry.

- [ ] **Step 1: Write the failing tests** (`dispatch.test.ts`), positions from `helpers/places.ts`:
  - `a TODA ride goes to members first, then everyone after 45 s`: member A in zone, non-member B nearby → on booking only A gets `ride:offer`; clock +45 s, `runSweep` → B gets it; A is not offered twice.
  - `a ride with no TODA goes to everyone at once`.
  - `far, stale, offline, full and schedule-closed drivers get nothing`; `a GCash ride skips drivers without a GCash number`.
  - `skip hides the ride from that driver for good`.
  - `GET /v1/driver/offers lists open offers only`.
  - `accept`: 200, `status: 'assigned'`, `payment.gcash.number` snapshot (then changing the profile number leaves the ride's), other drivers get `ride:offer_withdrawn`, passenger notified `ride_accepted`.
  - `accept needs an offer` → 409 `offer_gone` for a driver never offered.
  - `expiry after 5 min`: `runSweep` at +5 min → `expired`, `BookingEvent` actor `system`, passenger notified, offered drivers get withdrawn.
  - `stale online drivers go offline after 10 min`.
  - `a double sweep changes nothing` (second run returns zeros).
- [ ] **Step 2: Write the failing race tests** (`accept-races.test.ts`):
  - `parallel accepts: one winner, the loser keeps their seats`.
  - `one driver's parallel accepts never overbook`: capacity 4, two GROUP-of-3 rides accepted in parallel → one 200, one 409 `no_seats`, `capacityUsed` 3.
  - `a SOLO ride needs an empty trike and locks it`: SOLO accept with 1 seat used → `no_seats`; after SOLO accept, a CLASSIC accept → `no_seats`.
  - `cancel racing accept leaves seats consistent` (`Promise.all` of cancel and accept, 20 rounds): `capacityUsed` = sum of `seats` over the driver's assigned/arrived/on_trip rides.
  - `cancel from assigned gives the seats back` and clears a SOLO lock.
- [ ] **Step 3: Run** — Expected: FAIL.
- [ ] **Step 4: Implement.** Accept order: check offer (`offeredTo` has driver, `skippedBy` hasn't, status requested) → `reserveSeats` (`no_seats`) → claim booking `{ _id, status: 'requested', driverId: null }` → if claim fails `releaseSeats` and `offer_gone` → write event and emits through the same post-transition path as `transition()` (export `finishTransition`). Seat release registered in `afterTransition` for `drop_off` and `cancel` from assigned/arrived/on_trip.
- [ ] **Step 5: Run** — Expected: PASS.
- [ ] **Step 6: Commit** `feat(api): TODA-first dispatch, atomic accept with seats, and the sweep`.

### Task 7: Stops, progress and location relay

**Files:**
- Create: `apps/api/src/modules/bookings/stops.ts`, `apps/api/src/modules/drivers/stops.routes.ts`
- Modify: `bookings.routes.ts` (`POST /v1/bookings/:id/progress { event: 'arrive'|'board'|'drop_off'|'confirm_paid' }`), `packages/contracts/src/rides.ts` (`ProgressBody`, `StopOut`, `StopOrderBody`)
- Test: `apps/api/test/bookings/stops.test.ts`

**Interfaces:**
- Produces: stops added at accept (`addStops(b)`), `board` marks pickup done, `drop_off` marks drop-off done (registered in `afterTransition`); `listStops(driverId, pos): Promise<StopOut[]>`; `nextDropoffFor(driverId, pos): Promise<LngLat | null>` (first drop-off in `listStops`); location relay registered in `fixHooks`.

- [ ] **Step 1: Write the failing tests:**
  - `arrive → board → drop_off` by the driver moves the status and stops; a passenger sending progress → 403 `wrong_actor`; another driver → 404.
  - `drop-offs are listed only after their pickup`; `the rest are nearest first`; `the driver's order comes first and unknown ids are ignored`.
  - `the driver's location reaches the passengers of assigned, arrived and on-trip rides only` (`ride:driver_location`).
  - `driver cancel from arrived needs a reason, frees seats, tells the passenger`.
  - `dispatch heading uses the next drop-off` (a driver carrying a rider north is not offered a ride going south).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): stops, driver progress and live location relay`.

### Task 8: Payments, earnings and GCash change by email code

**Files:**
- Create: `apps/api/src/modules/payments/payments.routes.ts`, `payout.service.ts`, `earnings.ts`
- Modify: `packages/contracts/src/me.ts` (`PatchMeBody` rejects `payout`; `PayoutBody`, `CodeOnlyBody`, `EarningsOut`), `apps/api/src/modules/auth/token.models.ts` and `codes.service.ts` (purpose `change_payout`, stored `pending` value), `apps/api/src/modules/accounts/me.service.ts`
- Test: `apps/api/test/payments/payments.test.ts`

**Interfaces:**
- Produces: `POST /v1/bookings/:id/paid`; `confirm_paid` through progress sets `payment.confirmedAt`; `earnings(driverId, from: string, to: string): Promise<EarningsOut>` (`{ days: [{ day, rides, total }], total }`, Lucena days, `from`/`to` `YYYY-MM-DD`, at most 62 days).

- [ ] **Step 1: Write the failing tests:**
  - `I've paid is GCash only and doesn't change the status`: cash → 409 `not_gcash`; requested → 409 `not_allowed`; on_trip → 200, `claimedAt` set, driver notified `payment_claimed`.
  - `confirm_paid completes and stamps confirmedAt`.
  - `earnings read the saved total`: a GROUP of 3 total ₱75 and a CLASSIC ₱20 → day total 95; a cancelled ride is not counted; rides on two Lucena days split correctly across UTC midnight.
  - `PATCH /v1/me with payout → 400 validation_failed`.
  - `GCash change needs the emailed code`: `POST /v1/me/payout` → code mailed, number unchanged; wrong code → 401 `bad_code`; right code → number changed; the code is single use.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): GCash claim, driver-confirmed payment, earnings, payout change by code`.

### Task 9: Walk-ins and the meter

**Files:**
- Create: `apps/api/src/modules/walkins/walkins.routes.ts`, `meter.ts`
- Modify: `booking.model.ts` (`meterM`, `meterLastFix`), `packages/contracts/src/rides.ts` (`WalkInBody { point }`)
- Test: `apps/api/test/walkins/walkins.test.ts`

**Interfaces:**
- Produces: `startWalkIn(deps, driverId, point): Promise<BookingDoc>` (reserve 1 seat → create booking `kind: 'WALK_IN'`, `status: 'on_trip'`, pickup stop done, `payment.method: 'cash'`, `BookingEvent { from: null, to: 'on_trip', event: 'walk_in' }`); meter hook in `fixHooks` (core `classifyFix` on `meterLastFix`, kept fixes add core `legRoute(serverPack, prev, fix).distanceM`); `drop_off` of a WALK_IN sets `fare` from core `quoteFare({ bookingType: 'WALK_IN', distanceKm: max(meterM, 1)/1000, now })`, `dropoff` = driver's last position.

- [ ] **Step 1: Write the failing tests:**
  - `a walk-in starts on trip and takes a seat`; offline driver → 409 `offline`; full trike → 409 `no_seats`.
  - `fixes along a road meter the road distance`: fixes every 5 s along a Lucena street (from `helpers/places.ts`) → `meterM` within 10% of core `legRoute` between the ends.
  - `a GPS jump adds nothing to the meter`: one fix 2 km away 3 s later → `meterM` unchanged; drop-off fare total 20.
  - `drop_off prices the metered distance`: 3.2 km metered → total 30; then `confirm_paid` completes; earnings include it.
  - `the driver can't cancel a walk-in` → 403 `wrong_actor`.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): walk-ins with a server-side road meter`.

### Task 10: Chat

**Files:**
- Create: `apps/api/src/modules/chat/message.model.ts`, `chat.routes.ts`
- Create: `packages/contracts/src/chat.ts` (`MessageBody { text }` trimmed 1–1000, `MessageOut`)
- Test: `apps/api/test/chat/chat.test.ts`

**Interfaces:**
- Produces: `Message { bookingId, senderId, senderKind, text, at }` indexed `{ bookingId, at }`; `CHAT_GRACE_MS = 3_600_000`.

- [ ] **Step 1: Write the failing tests:**
  - `participants chat after accept and the other side gets chat:message`.
  - `before accept → 409 chat_closed`; `1 h after the ride ends → 409 chat_closed`, at 59 min it works.
  - `a stranger → 404`; `an admin reads but can't send` (admin rule only on GET).
  - `pages of 50, newest first, with before`.
  - `whitespace-only text → 400`.
  - `30 a minute` (with `rateLimit: true`, 31st → 429).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): ride chat between passenger and driver`.

### Task 11: Reports, appeals and ratings

**Files:**
- Create: `apps/api/src/modules/moderation/report.model.ts`, `reports.routes.ts`, `appeal.model.ts`, `appeals.routes.ts`, `ratings.routes.ts`
- Create: `packages/contracts/src/moderation.ts` (`REPORT_KINDS`, `ReportBody`, `ReportPatch`, `AppealBody`, `AppealTokenBody`, `AppealDecisionBody`, `RatingBody`, Out types)
- Modify: `account.model.ts` (`statusReason`), `review.routes.ts` (save `statusReason`), `auth.service.ts` (`checkPassword` adds `{ reason, until?, appealToken }` to the restriction error), `lib/tokens.ts` (`signAppeal`/`verifyAppeal`, 30 min, purpose `appeal`), `profiles.model.ts` (`rating: { sum, count }`), `booking-out.ts` (driver rating)
- Test: `apps/api/test/moderation/reports.test.ts`, `appeals.test.ts`, `ratings.test.ts`

- [ ] **Step 1: Write the failing tests:**
  - reports: `a ride's passenger or driver reports it once` (second → 409 `already_reported`; stranger → 404); `other needs text` (400); `admin moves it and it is audited`; `resolved and dismissed notify the reporter`.
  - appeals: `a banned login answers with reason and appealToken` (no tokens issued); `a wrong password never gets an appealToken` (401 `bad_credentials`); `file and read an appeal with the token`; `one pending at a time` (409 `appeal_pending`); `an active account's token can't appeal` (409 `not_restricted`, after unbanning); `approving reactivates the account and notifies`; `an admin account can't appeal` (403 `forbidden`); `an access token is not an appeal token` (401 `unauthenticated`).
  - ratings: `the passenger rates a completed ride once` (second → 409 `already_rated`; not completed → 409 `not_allowed`; driver → 404); `the driver's shown rating is sum/count to one decimal` (5 and 4 → 4.5) and `BookingOut` shows it.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS (the existing stage 2 test for a banned login still sees 403 `account_banned`).
- [ ] **Step 5: Commit** `feat(api): reports, appeals reachable while restricted, and driver ratings`.

### Task 12: Uploads, discount expiry and the running sweep

**Files:**
- Create: `apps/api/src/modules/uploads/cloudinary.ts`, `uploads.routes.ts`
- Create: `apps/api/src/modules/accounts/discount-expiry.ts`
- Modify: `apps/api/src/config.ts` (`cloudinary: { cloudName, apiKey, apiSecret } | null` from `CLOUDINARY_URL`), `.env.example`, `apps/api/src/server.ts` (start `setInterval(runSweep, 5000).unref()`, stop on close), `profiles.model.ts` (`documents: { purpose, publicId, at }[]`), `packages/contracts/src/me.ts` (`SignBody`, `DocumentBody`, `SignOut`)
- Test: `apps/api/test/uploads/uploads.test.ts`, `apps/api/test/accounts/discount-expiry.test.ts`, `apps/api/test/server.test.ts` (sweep starts and stops)

**Interfaces:**
- Produces: `signParams(params: Record<string, string | number>, apiSecret: string): string` (sorted `k=v` joined by `&`, then secret, SHA-1 hex); `signedDeliveryUrl(cfg, publicId): string`: `https://res.cloudinary.com/<cloud>/image/authenticated/s--<sig>--/<publicId>`, where `<sig>` is the first 8 characters of the url-safe base64 SHA-1 of `<publicId>` + secret.

- [ ] **Step 1: Write the failing tests:**
  - `signParams matches Cloudinary's documented example` (`{ eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop', public_id: 'sample_image', timestamp: 1315060510 }` with secret `abcd` → `bfd09f95f331f558cbd1320e67aa8d488770583e`).
  - `sign gives the caller's private folder` (`folder: todago/id_photo/<id>`, `type: 'authenticated'`; `gcash_qr` → `upload`); `no CLOUDINARY_URL → 503 uploads_disabled`.
  - `a document outside the caller's folder → 400 bad_upload`; inside → saved; an admin gets signed links.
  - `discount expiry runs once per Lucena day`: approved discount past `validUntil` → `none` and `discount_expired` notification; second sweep the same day does nothing; next day runs again.
  - `the server runs the sweep and stops it on close`.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.** Once-per-day guard: `meta` key `job:discount-expiry` holding the last Lucena day, claimed with a conditional update.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): Cloudinary signed uploads, nightly discount expiry, sweep on a timer`.

### Task 13: Role matrix by error code and the full scripted ride

**Files:**
- Modify: `apps/api/test/roles-matrix.test.ts`
- Create: `apps/api/test/rides/full-ride.test.ts`
- Modify: `docs/spec/rules.md` §13 only if a ruling changed a value (each change ledgered)

- [ ] **Step 1: Change the matrix:** a refused call is 401 `unauthenticated` (no caller) or 403 `forbidden`; an admitted call is any answer whose `error` is neither. Run — Expected: PASS for every route, including all stage 3 routes.
- [ ] **Step 2: Write the full ride** on a real HTTP server (`start(deps, 0)`) with socket.io clients for every account:
  - Two drivers online near the Lucena Grand Terminal, both in its TODA zone; a passenger quotes and books CLASSIC with GCash → both get `ride:offer`.
  - Both accept at once → one 200, one `offer_gone`; the loser gets `ride:offer_withdrawn`; the passenger gets `ride:updated` (assigned) and a `ride_accepted` notification.
  - Chat both ways; driver location relayed; arrive, board; passenger taps paid; drop off; confirm paid → completed; rating 5.
  - A second passenger books and cancels while requested → offered drivers get withdrawn.
  - A GROUP of 3 and a CLASSIC ride share driver A (capacity 4) → `capacityUsed` 4, a third ride isn't offered to A.
  - A SOLO ride goes only to an empty trike and locks it until drop-off.
  - A ride nobody takes expires after 5 min via `runSweep`.
  - Earnings for driver A equal the sum of the completed rides' `fare.total`.
- [ ] **Step 3: Run** `pnpm --filter @todago/api test -- full-ride` — Expected: PASS (if it fails, the bug is in the code: debug it, don't loosen the script).
- [ ] **Step 4: Run everything:** `pnpm -r typecheck`, `pnpm -r test`, `pnpm -r build` — Expected: all exit 0.
- [ ] **Step 5: Commit** `test(api): role matrix by error code and a full scripted ride`.
