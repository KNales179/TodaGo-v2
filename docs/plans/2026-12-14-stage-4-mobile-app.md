# Stage 4: Mobile App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the passenger and driver app in `apps/mobile`. It books, offers, rides, pays, chats and rates against the stage 3 API, with the town pack on the phone.

**Architecture:**
- Expo Router screens stay thin.
- Logic lives in plain TypeScript (`src/lib/**`, `src/features/**/*.logic.ts`) and is tested with Vitest in node.
- React Query holds server data, and socket events patch it.
- The map is one wrapper, drawn with react-native-svg until decision 0001 lands.

**Tech Stack:** Expo SDK 58, Expo Router, NativeWind 4, Reanimated 4, react-native-svg, @tanstack/react-query 5, socket.io-client 4.8, expo-secure-store, expo-file-system, expo-crypto, expo-location, expo-notifications, expo-image-picker and expo-haptics. Tests use Vitest 3.

**Spec:** `docs/spec/rules.md` §14 (with §7, §10, §11, §13).

## Global Constraints

- Never `git push`. Commit on main.
- The old repos (`toda-go/Backend`, `Frontend`, `WebAdmin`) are read-only.
- Erasable TypeScript only: no enums and no parameter properties, and `import type` for types.
- Python file edits use `newline='\n'`.
- Add native modules with `npx expo install` only.
- `src/lib/**` and `*.logic.ts` never import `react-native`, `expo-*` or React. Screens import logic, never the reverse.
- **Brand:**
  - Colours come only from `@todago/config` tokens: no hex in components except the SVG map's road greys, which are defined once.
  - Display text is Montserrat 700/800; body text is Inter 400/500/600.
  - Type scale: 28 / 20 / 16 / 13.
- **Touch targets:** at least 48 dp, and drivers' main actions at least 56 dp. Every Pressable has `accessibilityLabel` or visible text.
- **Every user-visible string** goes through `t()`, and `en` and `fil` have the same keys.
- **API base URL:** `EXPO_PUBLIC_API_URL`, else `http://10.0.2.2:4000`.

## Review Focus

1. **An access token expires mid-ride while several requests are in flight.** Expected: exactly one refresh, every call retried once, no sign-out. Tested in Task 2.
2. **A socket `ride:updated` arrives for a ride older than the cached one** (out of order after a reconnect). Expected: the older update never overwrites the newer one. Ordered by status rank, then `finishedAt`/`acceptedAt` presence. Tested in Task 3.
3. **The pack download fails halfway (signal drop) on first open.** Expected: the retry screen, nothing half-installed, and a retry that succeeds. Tested in Task 4.
4. **An offer's countdown reaches zero while the driver taps Accept.** Expected: the card shows "expired" and the server's `offer_gone` is shown, not a crash. Tested in Task 10's countdown logic.
5. **The phone's GPS gives a burst of poor fixes** (accuracy over 100 m, or the same point repeated). Expected: the sender throttles to one fix every 5 s or 20 m, and drops fixes worse than 100 m. Tested in Task 10.

---

### Task 1: Test rig, env, i18n, error messages

**Files:**
- Create:
  - `apps/mobile/vitest.config.ts`
  - `src/lib/env.ts`
  - `src/lib/i18n/{en,fil,index}.ts`
  - `src/lib/errors.ts`
- Tests: `apps/mobile/test/{i18n,errors}.test.ts`
- Modify:
  - `apps/mobile/package.json` (the `test` script runs `vitest run`; add `@todago/contracts`; add `vitest` as a dev dependency)

**Interfaces:**
- Produces:
  - `apiBase(): string`
  - `type Lang = 'en' | 'fil'`
  - `t(key: MsgKey, vars?: Record<string, string | number>): string`
  - `setLang(l: Lang)`, `getLang()`, `subscribeLang(fn)`, `langFromLocale(tag: string | null): Lang`
  - `errorMessage(code: string): string`, which uses `t('err.<code>')` when the key exists, else `t('err.unknown')`

**Steps:**
- [ ] Write the tests:
  - `fil` has exactly `en`'s keys.
  - `t` fills `{name}`.
  - `langFromLocale('fil-PH')` and `langFromLocale('tl')` give `fil`; `'en-US'` and `null` give `en`.
  - `errorMessage('quote_used')` is not the unknown message.
  - Every code in `KNOWN_CODES` (exported from `errors.ts`) has an `en` message.
  - An unknown code gives `err.unknown`.
- [ ] Run them and watch them fail. Implement. Run them and watch them pass. Commit.

### Task 2: API client and session

**Files:**
- Create: `src/lib/api/{http,client,session}.ts`
- Test: `test/api.test.ts`

**Interfaces:**
- Consumes: `apiBase`.
- Produces:
  - `class ApiFailure extends Error { status: number; code: string; extra: Record<string, unknown> }`
  - `interface TokenStore { load(): Promise<Tokens | null>; save(t: Tokens | null): Promise<void> }`, where `Tokens = { accessToken; refreshToken }`
  - `createSession(store, fetchImpl)`, returning:
    - `{ request<T>(method, path, body?, opts?: { auth?: boolean }): Promise<T>; signIn(tokens: TokensOut); signOut(); restore(); current(): Tokens | null; subscribe(fn) }`
    - On a 401 with code `unauthenticated`, a single shared refresh, then one retry.
    - If the refresh fails, `signOut()` runs and the call throws `ApiFailure(401, 'signed_out')`.
    - A network error throws `ApiFailure(0, 'network')`.
  - `createApi(session)`: one method per route the app uses (the list in spec §13/§14), each typed with contracts types.

**Steps:**
- [ ] Write the tests:
  - Three parallel calls hitting a 401 trigger 1 refresh call, and all three resolve.
  - A failed refresh signs out and throws `signed_out`, and `current()` is null.
  - The error body `{ error: 'quote_used' }` with status 409 becomes `ApiFailure` 409 `quote_used`.
  - A fetch rejection becomes `network`.
  - `restore()` reads the store.
  - `auth: false` sends no Authorization header.
- [ ] RED, then GREEN. Commit.

### Task 3: Socket bridge and cache patches

**Files:**
- Create:
  - `src/lib/live/patches.ts` (pure)
  - `src/lib/live/socket.ts` (socket.io-client wrapper)
- Test: `test/patches.test.ts`

**Interfaces:**
- Produces:
  - `newerBooking(a: BookingOut | undefined, b: BookingOut): BookingOut`: the one further along; ties go to `b`.
    - Status rank: requested 0, assigned 1, arrived 2, on_trip 3, then completed, cancelled and expired 4.
  - `mergeOffers(list, offer)` (dedupes by `bookingId`) and `dropOffer(list, bookingId)`
  - `appendMessage(list, msg)` (dedupes by id, keeps time order)
  - `connectLive(url, token, handlers)`, returning `{ close(); sendFix(fix): Promise<boolean> }`, where `sendFix` resolves true on an ack within 3 s.

**Steps:**
- [ ] Tests for each pure function. These include Review Focus 2: an `assigned` update arriving after `on_trip` keeps `on_trip`.
- [ ] RED, then GREEN. Commit.

### Task 4: Town pack on the phone

**Files:**
- Create:
  - `src/lib/pack/fs-storage.ts` (expo-file-system; not unit-tested)
  - `src/lib/pack/pack.logic.ts`
- Test: `test/pack.test.ts`

**Interfaces:**
- Consumes: core `downloadPack`, `installedPack`, `checkUpdate`, `loadPack`, and core's memory storage in tests.
- Produces:
  - `packState(installed: PackManifest | null, sync: { version: string } | null): 'missing' | 'ready' | 'update'`
  - `ensurePack(deps, base, onProgress)`: downloads only when missing, and throws `PackFailed` (wrapping the cause) on failure.
  - `readLoadedPack(storage): Promise<LoadedPack | null>`, using core `loadPack` with the files `roads.bin`, `boundary.json`, `road-names.json` and `places.json`.

**Steps:**
- [ ] Tests:
  - `packState` covers its three cases.
  - Review Focus 3: a fetch that fails on the second file leaves `installedPack` null. Then a retry with a working fetch installs it.
- [ ] RED, then GREEN. Commit.

### Task 5: UI kit, theme, intro

**Files:**
- Create:
  - `src/components/ui/*.tsx`
  - `src/lib/theme.ts` (mode preference: system, light or dark)
  - `src/features/intro/{Intro.tsx,wake.logic.ts}`
- Test: `test/wake.test.ts`

**Interfaces:**
- Produces:
  - `wakeStep(state: { startedAt; answeredAt: number | null; introDoneAt: number | null }, now): 'intro' | 'idle' | 'idle_waking' | 'done' | 'offline'`, with these values:
    - `idle_waking` once the intro has ended and 3 s have passed since `introDoneAt`
    - `offline` 60 s after `startedAt` with no answer
    - `done` as soon as both the intro and the answer are in
  - UI kit components as spec §14 lists them.

**Steps:**
- [ ] Wake tests for each step. RED, then GREEN.
- [ ] Build the kit and the intro (the intro's motion timings are in the code comments). Typecheck. Commit.

### Task 6: App shell and accounts

**Files:**
- Create:
  - `src/app/_layout.tsx` (rewrite)
  - `src/app/(auth)/{welcome,login,register,verify,forgot,reset}.tsx`
  - `src/app/restricted.tsx`
  - `src/features/auth/auth.logic.ts`
  - `src/lib/app-context.tsx`
- Test: `test/auth.test.ts`

**Interfaces:**
- Produces:
  - `homeFor(me: MeOut | null): '/(auth)/welcome' | '/(passenger)' | '/(driver)' | '/verify'`
  - `restrictionFrom(err: ApiFailure): { reason: string; until: string | null; appealToken: string } | null`
  - `cooldownLeft(sentAt: number, now: number): number`, counting 60 s

**Steps:**
- [ ] Tests:
  - A driver goes to `(driver)` and a passenger to `(passenger)`.
  - An unverified account goes to `/verify`.
  - A 403 with `extra.appealToken` gives a restriction.
  - `cooldownLeft` counts down to 0.
- [ ] RED, then GREEN. Build the screens. Typecheck. Commit.

### Task 7: Map wrapper

**Files:**
- Create:
  - `src/features/map/{MapView.tsx,map.logic.ts}`
- Test: `test/map.test.ts`

**Interfaces:**
- Produces:
  - `fitView(points: LngLat[], w, h, padPx): { project(p: LngLat): [number, number] }`: equirectangular with cos(lat) scaling, so both ends fit.
  - `roadsInBox(pack: LoadedPack, box, max): LngLat[][]`
  - `MapView` props: `{ centre; lines: { coords; role: 'route' | 'alt' | 'travelled' }[]; markers: { point; kind: 'pickup' | 'dropoff' | 'trike' | 'me' }[]; onPress? }`

**Steps:**
- [ ] Tests:
  - Every input point lands inside [pad, w − pad].
  - A single point is centred.
  - `roadsInBox` returns only roads crossing the box.
- [ ] RED, then GREEN. Commit.

### Task 8: Passenger booking

**Files:**
- Create:
  - `src/app/(passenger)/{_layout,index}.tsx`
  - `src/features/booking/{booking.logic.ts,WhereTo.tsx,QuoteSheet.tsx}`
  - `src/lib/saved-places.ts`
- Test: `test/booking.test.ts`

**Interfaces:**
- Produces:
  - `searchPlaces(search, saved, query, near): Result[]`: saved places that match come first, at most 20.
  - `discountLine(q: FareQuote): string | null`, e.g. "Student −20% (was ₱25)".
  - `bookErrorAction(code)`:
    - `quote_expired` and `fare_changed` → `'requote'`
    - `active_ride_exists` → `'open_active'`
    - anything else → `'show'`

**Steps:**
- [ ] Tests for the three functions. RED, then GREEN. Build the screens. Commit.

### Task 9: Passenger live ride, pay, rate, chat

**Files:**
- Create:
  - `src/app/(passenger)/ride/[id].tsx`
  - `src/app/chat/[id].tsx`
  - `src/features/ride/{ride.logic.ts,RideStepper.tsx,DriverCard.tsx,PayCard.tsx,RateSheet.tsx}`
- Test: `test/ride.test.ts`

**Interfaces:**
- Produces:
  - `rideView(b: BookingOut, role: 'passenger' | 'driver'): { step: 0 | 1 | 2 | 3 | 4; titleKey: MsgKey; primary: RideEvent | 'paid' | 'rate' | null; canCancel: boolean; canChat: boolean }`
    - `canCancel` = `allowed.includes('cancel')`
    - `canChat` holds while `assigned`, `arrived` or `on_trip`
    - The driver's `primary` is the first of `arrive`, `board`, `drop_off` or `confirm_paid` in `allowed`
    - The passenger's `primary` is `'paid'` when GCash, completed and not claimed; else `'rate'` when completed

**Steps:**
- [ ] Tests for each status and role. RED, then GREEN. Build. Commit.

### Task 10: Driver home, offers, stops, walk-in, position

**Files:**
- Create:
  - `src/app/(driver)/{_layout,index}.tsx`
  - `src/features/driver/{offers.logic.ts,fix-sender.logic.ts,walkin.logic.ts,OfferCard.tsx,StopList.tsx,OnlineToggle.tsx}`
- Test: `test/driver.test.ts`

**Interfaces:**
- Produces:
  - `secondsLeft(expiresAt: string, now: number): number` (never below 0), and `offerExpired(...)`
  - `FixGate` with `accept(fix: { point; accuracyM; at }): boolean`:
    - `true` when 5 s have passed or the trike moved 20 m since the last accepted fix
    - Fixes with accuracy over 100 m are refused
  - `liveFare(meterM: number | null, cfg: FareConfig, now: Date): number`: a WALK_IN `quoteFare` total over `meterM`, or `cfg`'s base when null
  - `moveStop(order: string[], id, dir: -1 | 1): string[]`

**Steps:**
- [ ] Tests, including Review Focus 4 and 5. RED, then GREEN. Build. Commit.

### Task 11: History, earnings, profile, push, settings

**Files:**
- Create:
  - `src/app/(passenger)/{history,profile}.tsx`
  - `src/app/(driver)/{history,earnings,profile}.tsx`
  - `src/features/profile/{upload.logic.ts,payout.tsx,documents.tsx}`
  - `src/lib/push.ts`
- Test: `test/profile.test.ts`

**Interfaces:**
- Produces:
  - `cloudinaryForm(sign: SignOut, file: { uri; name; type }): { url: string; fields: Record<string, string> }`. The url is `https://api.cloudinary.com/v1_1/<cloud>/image/upload`; the fields are `api_key`, `timestamp`, `signature`, `folder`, `public_id` and `type`.
  - `peso(n)`, and `weekRange(now): { from; to }` in Lucena days (UTC+8)

**Steps:**
- [ ] Tests. RED, then GREEN. Build. Commit.

### Task 12: Maestro flows and the whole-app check

**Files:**
- Create:
  - `apps/mobile/.maestro/{passenger-book.yaml,driver-accept-ride.yaml,cancel.yaml,signup.yaml}`
  - `apps/mobile/.maestro/README.md`
- [ ] Add `testID`s the flows use.
- [ ] Run `pnpm -r typecheck`, `pnpm -r test`, and `npx expo export --platform android --output-dir %TEMP%/todago-export`. All exit 0.
- [ ] Commit.
