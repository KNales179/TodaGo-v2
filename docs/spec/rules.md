# TODA-GO rules spec (stages 0 to 6)

Date: 2026-12-14. Design: `docs/rebuild-plan/index.html` (published at https://claude.ai/artifact/1yqmJVitxQQ286chzxmAkG). This file pins the exact rules that `packages/core` implements and tests. Values marked **(kept)** come from the old backend (`Backend/toda-go-backend`, read-only keepsake). Values marked **(new)** are decisions made for the rebuild; each one says why.

## 1. Coordinates and units

- A point is `LngLat = [lng, lat]`, the same order as GeoJSON and Sakto. Lines are `LngLat[]`.
- Distances are in metres internally. Fares take kilometres. Money is whole pesos (`number`, integer).
- Lucena centre for tests: `[121.6172, 13.9318]`.

## 2. Fares

Defaults, editable later by the admin (stage 5). Shape: `FareConfig`.

| Rule | Used by | First km | Fare for first km | Each extra km or part of one | Charged |
|---|---|---|---|---|---|
| regular **(kept)** | CLASSIC, GROUP, WALK_IN | 2 | ₱20 | ₱5 | per passenger |
| special **(kept)** | SOLO | 2 | ₱60 | ₱10 | per trip |

- SOLO short trip **(kept)**: distance ≤ 1 km costs ₱30 flat.
- Extra km are counted up: `ceil(max(0, distanceKm − baseKm))`. Example: 2.01 km regular = ₱25. 4.0 km = ₱30.
- Party size **(new: reject, don't clamp)**: CLASSIC = 1, SOLO = 1 (whole trike), WALK_IN = 1 per walk-in passenger, GROUP = 2 to 5. A GROUP outside 2–5 is an error (`invalid_party_size`). The old code silently changed 9 to 5. Rejecting avoids charging a different number than the rider asked for.
- Distance ≤ 0 or not a finite number is an error (`invalid_distance`).
- Discount **(kept: 20%, senior/pwd/student; new: expiry and scope)**:
  - Applies only if the discount is approved and `validUntil` is after `now`. The old code never checked expiry.
  - Applies to **one passenger's share**, the account holder's, not the whole group. The old code took 20% off all 5 seats when one student booked.
  - For SOLO (per trip) it applies to the whole trip fare.
  - `discountAmount = round(share × percent / 100)`.
- The total is computed **once** and saved on the booking. Earnings and history read `fare.total` and never multiply by seats again. This fixes the old group double count.
- Result `FareQuote`: `{ rule, bookingType, distanceKm, billableExtraKm, partySize, perPassenger, subtotal, discountPct, discountAmount, total }`.

Worked examples (these become tests):

| Case | Result |
|---|---|
| CLASSIC 1.5 km | total 20 |
| CLASSIC 2.01 km | total 25 |
| CLASSIC 4.0 km | total 30 |
| GROUP of 3, 2.5 km | perPassenger 25, subtotal 75, total 75 |
| GROUP of 3, 2.5 km, student holder | discount round(25×0.2)=5, total 70 |
| SOLO 0.8 km | total 30 |
| SOLO 1.2 km | total 60 |
| SOLO 3.5 km | 60 + 2×10 = 80 |
| SOLO 3.5 km, senior | 80 − 16 = 64 |
| CLASSIC 3 km, student expired yesterday | total 25, no discount |

## 3. TODA matching

A TODA has a terminal point, lines (each `LngLat[]`; the first is the main line), and stops (final destinations and served destinations, each a point). All constants **(kept)**:

| Name | Metres | Meaning |
|---|---|---|
| PICKUP_ROUTE_M | 300 | pickup must be within this of one of the TODA's lines |
| DEST_ROUTE_M | 250 | the trip is served if the destination is within this of a line… |
| DEST_STOP_M | 200 | …or within this of a stop, and the stop is "forward" |
| STOP_ANY_DIRECTION_M | 50 | this close to a stop, direction doesn't matter |
| FORWARD_MAX_DEG | 90 | forward = bearing stop→destination within 90° of the main line's direction at the stop |
| INTODA_M | 100 | pickup this close to the chosen TODA's terminal → `INTODA` |
| NEARTODA_M | 300 | this close → `NEARTODA`; otherwise `FAR` |
| DRIVER_ZONE_DEFAULT_M | 100 | a driver is in a TODA's zone if within its `radiusMeters` (0 → this default) of the terminal |

- Inactive TODAs and TODAs with no lines are skipped.
- If a TODA has a main line with fewer than 2 points, a stop within DEST_STOP_M counts, with no direction check.
- Candidates are sorted by distance from pickup to terminal, then by destination-to-line distance, then by pickup-to-line distance. The first one is the matched TODA.
- Result `TodaMatch`: `{ todaId: string | null, candidateIds: string[], zone: 'INTODA' | 'NEARTODA' | 'FAR' }`. No candidate means `todaId: null` and zone `FAR`.
- **(new)** The driver's zone is worked out by the server from the driver's position (`driverZone`), never from a flag sent by the phone.

## 4. Ride lifecycle

There is one `status` per ride. **(new: replaces status + progressStatus + task states.)**

States: `requested`, `assigned`, `arrived`, `on_trip`, `awaiting_payment`, `completed`, `expired`, `cancelled`. The last three are final.

| From | Event | Allowed actor | To |
|---|---|---|---|
| requested | accept | driver | assigned |
| assigned | arrive | driver | arrived |
| arrived | board | driver | on_trip |
| on_trip | drop_off | driver | awaiting_payment |
| awaiting_payment | confirm_paid | driver | completed |
| requested | expire | system | expired |
| requested | cancel | passenger, admin | cancelled |
| assigned, arrived | cancel | passenger, driver, admin | cancelled |
| on_trip | cancel | admin **(new: once the rider is aboard, only an admin can cancel)** | cancelled |

- `cancel` requires a non-empty reason (`reason_required`).
- Any other pair is `not_allowed`. A known move by the wrong actor is `wrong_actor`. Final states allow nothing, so a double tap or a retry is harmless.
- Whether the actor owns the ride is checked in the API (stage 3), not in core.
- Result: `{ ok: true, to }` or `{ ok: false, error: 'not_allowed' | 'wrong_actor' | 'reason_required' }`.

## 5. Dispatch

- Seats needed: CLASSIC 1, GROUP partySize, SOLO the trike's full `capacityTotal` (4 or 6, **kept**).
- A driver is **eligible** when all of these hold:
  - online
  - last seen less than 60 s ago
  - not banned
  - not locked to a SOLO ride
  - free seats (`capacityTotal − capacityUsed`) ≥ seats needed; for SOLO, `capacityUsed` must be 0
  - within 3 km (straight line) of the pickup
  - heading fits: if the driver has riders aboard or assigned, the angle between the bearing pickup→new destination and the bearing driver→driver's next drop-off is ≤ 90°
- Eligible drivers are sorted nearest first.
- **Offer phase** by time since the request:
  - < 45 s, and the ride has a TODA with zone INTODA or NEARTODA → `toda_members`: only drivers whose server-computed zone is that TODA.
  - otherwise → `everyone`.
  - ≥ 5 min → `expire`.
  - **(new)** This fallback fixes rides being shown to no one.
- **Constants:** TODA_WINDOW_MS 45 000; EXPIRE_MS 300 000; DRIVER_STALE_MS 60 000; NEAR_PICKUP_M 3 000; HEADING_MAX_DEG 90.
- The trike colour-day schedule filter is in §13 (stage 3).

## 6. Town pack (routing and search)

- The routing code is ported from Sakto (`C:\Users\sinum\Desktop\Projects\Sakto`, commit f5d18fe), unchanged except for import paths:
  - geo: `distance`, `boundary`
  - routing: `graph-format`, `astar`, `snap`, `names`, `options`
  - search: `places`, `categories`
  - the pack builder scripts
- The same code runs on the phone and on the server. The server re-checks a quote with it at booking time (stage 3).
- `quoteTrip(pack, from, to, input)` = snap both ends, route with A*, then `quoteFare` on `route.distanceM / 1000`.
- On the phone, the map file is PMTiles if MapLibre React Native can read it locally, otherwise MBTiles. This is decided by the stage 1 spike and recorded in `docs/decisions/0001-map-file.md`.

## 7. Brand tokens (from the locked brand)

| Token | Light | Dark |
|---|---|---|
| bg | #ffffff | #0b1424 |
| surface | #f2f5fa | #14213a |
| ink | #0f1c2e | #e8eef8 |
| muted | #4a5b70 | #9fb0c6 |
| line | #dfe6ef | #22324f |
| primary | #144c93 | #5b9be8 |
| onPrimary | #ffffff | #0b1424 |
| accent | #da2d2f | #ff6b6b |
| accentText | #c8282b | #ff6b6b |
| error | #b3261e | #ff8a80 |
| gold | #f2b705 | #f2b705 |

- Fonts: display is Montserrat 800 (700 for section headings); body is Inter 400/500/600.
- Type scale: 28 / 20 / 16 / 13.
- Every text pair (ink, muted, primary, accentText and error on bg and on surface; onPrimary on primary) must reach a contrast of at least 4.5:1, enforced by a test.
- `accent` (#da2d2f, the logo red) reaches only 4.37:1 on the light surface. So it's used for the logo, icons and large display text. Small red text uses `accentText` (#c8282b, 5.06:1 on surface).

## 8. Services (for later stages, recorded now)

- **Database:** MongoDB Atlas, a new cluster that the user creates for the rebuild. The old cluster is never connected to.
- **Email:** Brevo transactional API, called with plain `fetch` to `https://api.brevo.com/v3/smtp/email`, the same as BEYA and FiCo. Settings: `BREVO_API_KEY`, `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME=TODA-GO`. With no key, emails print to the console. In demo, codes show on screen. The free plan allows 300 emails a day.
- **Hosting:**
  - The API runs on Render's free tier, with a pinger calling `/health` every 10 minutes.
  - The admin and the packs go on Render static hosting.

## 9. Repo

- Location: `C:\Users\sinum\Desktop\Projects\toda-go\todago\`, a new git repository. Commit locally only; the user pushes.
- The old repos under `Backend/`, `Frontend/` and `WebAdmin/` are never modified.
- Stack:
  - pnpm workspaces with `pnpm -r` scripts (Turborepo dropped in stage 0: Windows Application Control blocks its binary)
  - TypeScript strict, Vitest, Node 24
  - `apps/api`: Express 5
  - `apps/admin`: Vite + React + Tailwind 4
  - `apps/mobile`: Expo, latest stable SDK, with NativeWind
  - `packages/core`: pure TypeScript, consumed as source
  - `packages/config`: shared tsconfig and brand tokens
  - `packages/contracts`: Zod schemas for every API request and response, added in stage 2

## 10. Town pack on the phone (stage 2)

The phone downloads Lucena once and then routes, searches, quotes and draws the map by itself. The server is only needed for what is live. The download code is Sakto's `src/pack/store.ts`, with two parts made pluggable so it runs on React Native and in tests:

- **Storage** is a `PackStorage` with two areas, `live` and `staging`, each holding files by name. Sakto used the browser's Cache Storage; the phone will use Expo's file system (stage 4); tests use memory.
- **Hashing** is a `sha256Hex(bytes)` function passed in. Sakto used WebCrypto, which Hermes lacks; the phone will use `expo-crypto`; tests use `node:crypto`.

Kept from Sakto, unchanged:

- Every file downloads into `staging` and is checked against its `bytes` and `sha256` in `manifest.json`. One failed check throws `<name> failed its check`, and the installed pack is left alone.
- When all files pass, they are copied into `live` with the manifest written last, so a dropped signal never leaves half a pack.
- `staging` is cleared before and after every download.
- Progress is reported from 0 to 1, and each file is reported once it has passed its check.
- An update is found only when the version or any file hash differs.
- Requests add `?fresh=<tag>` so no cache serves an old file.

The API serves the pack at `/packs/lucena/*`. `manifest.json` is sent with `Cache-Control: no-cache`; other files are immutable for a day. `GET /v1/sync` returns the town pack version, the TODA pack version and the fare config version in one small response. The app uses it on every open to download only what changed.

## 11. Trip planning (stage 2)

This is Sakto's `router.worker.ts` request logic and its `trip/plan.ts` and `trip/track.ts`, ported into `packages/core` unchanged except that the worker messaging is dropped (the phone calls it directly).

- `loadPack({ roadsBin, boundary, roadNames })` decodes the pack once.
- `planTrip(pack, from, to)` returns one of:
  - `outside`: either end is outside the Lucena boundary
  - `no-road`: no road near either end
  - `no-route`
  - `route`, with `options`: the usual route first, then up to 2 alternatives, each `{ distanceM, coords, via }`, where `via` is the street that sets it apart
- Routing follows the tricycle rules built into the pack:
  - National highways cost more, so the usual route avoids them where a local road is reasonable.
  - The pickup snaps to where a tricycle would stop (the nearest pickup road, unless the person is in a village).
  - The drop-off snaps to the nearest road.
- `quoteTrip(pack, from, to, fare)` plans the trip and prices every option with `quoteFare`. It returns `{ ok: true, options: [{ route, quote }] }`, with the usual route first, or `{ ok: false, error }`, where the error is `outside`, `no_road`, `no_route`, `invalid_distance` or `invalid_party_size`.
- `legRoute(pack, from, to)` gives the road actually driven between two GPS fixes, by distance only. It falls back to the straight line when no road is within 60 m or the road route is longer than 3 × straight + 150 m.
- `PlanWatch`: a fix more than 75 m from the planned route, twice in a row after joining it, means the ride left the plan.
- `TripTracker` and `classifyFix` measure a walk-in ride. They keep fixes with accuracy ≤ 35 m, drop jumps faster than 22 m/s and wobble smaller than both accuracies (minimum 8 m), and join kept fixes with `legRoute`.

## 12. API foundations (stage 2)

**Shape**
- Every route is under `/v1`, except `/health` and `/packs`.
- Request bodies are validated with Zod schemas from `packages/contracts`.
- Responses use fixed output shapes, never raw database records.
- Errors are `{ error: <code> }`, with `issues` added for `validation_failed`.

| HTTP | Error codes |
|---|---|
| 400 | `validation_failed`, `invalid_json` |
| 401 | `unauthenticated`, `bad_credentials`, `bad_code`, `code_expired`, `too_many_tries`, `refresh_invalid`, `refresh_reused`, `mfa_invalid` |
| 403 | `forbidden`, `account_suspended`, `account_banned`, `email_unverified` |
| 404 | `not_found` |
| 409 | `email_taken`, `already_member`, `conflict` |
| 429 | `too_many_requests`, `resend_too_soon` |
| 500 | `internal` (no stack trace) |

**Rules (who may call a route)**
- Every route is declared with a rule: `public`, or a list of roles from `passenger`, `driver`, `president`, `admin`, `superAdmin`.
- A route declared without a rule, or any Express route not declared through the registry, throws `unruled_route: <METHOD> <path>` at startup.
- Rule checks:
  - A missing or invalid access token gives 401.
  - The wrong role gives 403.
  - `superAdmin` passes every `admin` rule.
  - `president` is held by a driver whose profile has `isPresident`, and it passes `driver` rules too.
- The account is loaded on every request, so a ban or suspension applies at once:
  - `banned` gives `account_banned`.
  - `suspended` with `suspendedUntil` in the future gives `account_suspended`.
  - A suspension that has ended counts as active.
- Ownership ("is this your record?") is checked in the service, never by the rule.

**Accounts**
- One `Account` per person: `email` (trimmed, lowercased, unique), `passwordHash`, `roles[]`, `status` (`active` | `suspended` | `banned`), `suspendedUntil`, `emailVerified`, `totp` (admins only).
- Passwords are 8–128 characters. They are hashed with Node's `scrypt` (N=16384, r=8, p=1, 16-byte salt, 64-byte key), stored as `scrypt$<salt b64>$<hash b64>`, and compared in constant time. (new: avoids native bcrypt and argon2 binaries, which Windows Application Control may block.)
- Register (`POST /v1/auth/register`) creates a passenger or a driver with their profile. A new account cannot log in to booking routes until the email is verified (`email_unverified`), but it can verify, resend and read `/v1/me`.
- Phone numbers are accepted as `09XXXXXXXXX` or `+639XXXXXXXXX` and stored as `+639XXXXXXXXX`.

**Tokens**
- The access token is a JWT (HS256, `jose`) that lasts 15 minutes. Claims: `sub` (account id) and `roles`. The secret is `JWT_SECRET`, at least 32 characters.
- The refresh token is 32 random bytes (base64url), stored only as a SHA-256 hash with `familyId` and `expiresAt` (30 days).
- Refresh rotates: the old token is marked used and a new one in the same family is issued.
- Presenting a used token revokes its whole family (`refresh_reused`).
- Logout revokes the presented token's family. A ban, a suspension or a password reset revokes all of the account's tokens.

**Email codes (kept: 6 digits, 10 minutes, 60 s resend cooldown)**
- Codes come from `crypto.randomInt`, are 6 digits, and have a purpose: `verify_email` or `reset_password`.
- Each is stored as an HMAC-SHA256 with `CODE_SECRET` over `purpose:accountId:code`. It allows 5 tries and lasts 10 minutes, and a new code replaces the old one.
- Resending within 60 s gives `resend_too_soon` (429).
- Wrong codes give `bad_code`. Each try is claimed atomically before the code is compared, so parallel guesses can't exceed 5. The 6th try (and any after it) gives `too_many_tries` until a new code is sent or the old one expires.
- If the sign-up email can't be sent, the account is still created and the answer says `codeSent: false`; the unsent code doesn't start the resend cooldown.
- Rate-limit keys group IPv6 addresses by /56, so a phone can't dodge a limit by changing address inside its block.
- Mail goes through Brevo when `BREVO_API_KEY` is set, otherwise it prints to the console. When `DEMO_MODE=true`, the response also carries `demoCode`, so codes show on screen.
- Forgot password always answers 200, even for an unknown email.
- A verified reset code returns a one-time `resetToken` (random, stored hashed, 15 minutes). `POST /v1/auth/reset-password` needs that token and the new password.

**Admin two-step login (kept: TOTP, window 1; new: required for every admin, not just the super admin)**
- An admin login with a correct password returns `{ mfa: 'verify' | 'setup', mfaToken }`. The `mfaToken` is a 5-minute JWT with purpose `mfa`. `setup` also returns `secret` (base32, 20 bytes) and `otpauthUrl` (issuer `TODA-GO`).
- `POST /v1/auth/mfa { mfaToken, code }` checks an RFC 6238 TOTP code (SHA-1, 6 digits, 30 s steps, ±1 step) and returns the tokens. On setup, it saves the secret.
- The TOTP code is our own (no library) and is tested against the RFC 6238 test vectors.
- The first super admin is created by `pnpm --filter @todago/api create:superadmin <email> <password>`. Only a super admin can create admins.

**Rate limits**
- Login: 10 tries per 15 minutes per IP and email.
- Code sends: the 60 s cooldown per account, plus 20 per hour per IP.

**Profiles**
- `PassengerProfile`: `name`, `phone`, `emergencyContact?`, `discount: { kind, status: 'none' | 'pending' | 'approved' | 'rejected', validUntil? }`.
- `DriverProfile`: `name`, `phone`, `licenseNo`, `plate`, `trikeColor`, `capacity` (4 | 6), `todaId?`, `isPresident`, `verification: { status: 'pending' | 'approved' | 'rejected', reviewedBy?, note? }`, `payout: { gcashNumber? }`.
- `GET /v1/me` returns the account and its profile.
- `PATCH /v1/me` edits the name, phone, emergency contact, trike colour and payout. It never edits roles, status, verification, discount status, `todaId` or `isPresident`.
- `POST /v1/me/discount { kind, validUntil }` sets the discount to pending. An admin approves or rejects it.
- An admin approves or rejects a driver's verification.
- An admin sets an account's status (`active`, `suspended` with `until`, `banned`) with a required reason.
- Every admin action writes an `AuditLog { actorId, action, targetType, targetId, details, at }`.
- ID photos and selfies (Cloudinary) come in stage 3, when the Cloudinary account exists.

**TODAs**
- `Toda`: `name` (unique), `terminal` (GeoJSON Point), `zoneRadiusM` (0 means 100), `barangay`, `active`.
- `TodaLine`: `todaId`, `name`, `path` (LineString, at least 2 points), `stops[]` (`{ name, point }`), `isMain`.
- Points must be finite with lng in [-180, 180] and lat in [-90, 90], or the request gets `validation_failed`.
- Anyone may read TODAs. Admins create and edit TODAs and lines, and appoint a president, who must be a member driver.
- A president, for their own TODA only, invites a driver who has no TODA. The driver accepts the invite to join (decided: an invite, not pulling a driver in).
- `GET /v1/todas/pack` returns `{ version, todas: TodaLine[] (core shape), fares }`, so the phone matches TODAs offline. `version` goes up by one on every TODA or line edit.

**Fares**
- `FareConfig` is versioned: `version`, `regular`, `special`, `discounts`, `effectiveFrom`, `createdBy`. Old versions are kept.
- When none exists, version 1 is seeded from core's `DEFAULT_FARE_CONFIG`.
- `GET /v1/fares/current` is public. An admin posts a new version.
- Validation: money and kilometres must be finite and ≥ 0, `baseKm` > 0, and the discount percent an integer from 0 to 100.

**Live connection (Socket.IO)**
- A socket connects with `auth: { token }` (the access token). Invalid tokens and banned or suspended accounts are refused with `unauthenticated`, `account_banned` or `account_suspended`.
- A connected socket joins the rooms `account:<id>` and `role:<role>` for each of its roles.
- `emitToAccount(id, event, data)` sends to one person.
- Banning or suspending an account disconnects its sockets.

**Settings (`apps/api/.env`)**
- `PORT`: empty or missing means 4000.
- `MONGODB_URI`, `JWT_SECRET`, `CODE_SECRET`, `BREVO_API_KEY`, `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME`, `DEMO_MODE`, `PACKS_DIR` (default `../../packs`), `CORS_ORIGINS`.
- A missing required setting stops startup with its name.

**Background jobs:** none is needed in stage 2 (expired codes, reset tokens and refresh tokens are removed by MongoDB TTL indexes). The sweep arrives in stage 3 (§13).

## 13. Rides end to end (stage 3)

Everything a ride needs on the server: quotes, bookings, dispatch, stops, walk-ins, payments, chat, notifications, reports, appeals and ratings. The rules from §2–§5 are applied by calling `packages/core`; the API adds ownership, storage, timing and events. New error codes are listed with their HTTP status where they first appear.

**Trike colour-day schedule (kept: weekly segments, colours yellow and green)**
- `ScheduleConfig` (one, key `global`): `days.monday … days.sunday`, each a list of segments `{ start: 'HH:mm', end: 'HH:mm', allowed: 'none' | 'yellow' | 'green' | 'both' }`. A segment covers `start ≤ t < end`; `end` may be `24:00`.
- Time is Lucena time, UTC+8 all year (the Philippines has no daylight saving).
- core `scheduleAllows(schedule, trikeColor, at)`:
  - no schedule saved, or no segment covering the time → allowed (new: an empty schedule never blocks every driver);
  - `both` → allowed; `none` → refused;
  - `yellow` / `green` → allowed only when the colour, trimmed and lowercased, is that word.
- A driver the schedule refuses gets no offers and cannot go online (`schedule_closed`, 403). A ride they already have carries on.
- Admins read and replace it (`GET`/`PUT /v1/admin/schedule`, audited). It ships in the TODA pack as `schedule`, and saving it bumps the TODA pack version.

**Quotes**
- The server loads the Lucena town pack once from `PACKS_DIR` with core `loadPack`. With no pack, quotes answer `pack_missing` (503).
- `POST /v1/quotes` (passenger) `{ pickup: { point, label }, dropoff: { point, label }, bookingType: CLASSIC | GROUP | SOLO, partySize? }` runs core `quoteTrip` with the current fares and the passenger's own discount, and core `matchToda` with the TODA pack. Errors: `outside`, `no_road`, `no_route` (422), `invalid_party_size` (400).
- The quote is saved and lives 10 minutes: `{ quoteId, expiresAt, faresVersion, todaId, zone, options: [{ index, distanceM, via, coords, fare: FareQuote }] }`. The quoted price is honoured for those 10 minutes even if an admin changes the fares.
- The phone shows its own offline quote first; the server's quote is the one that's booked.

**Bookings**
- `Booking`: `kind` (CLASSIC | GROUP | SOLO | WALK_IN), `status` (§4), `passengerId` (null for walk-ins), `driverId`, `partySize`, `seats` (set at accept), `pickup`, `dropoff` (`{ point, label }`), `route` (coords), `distanceM`, `todaId`, `zone`, `fare` (the `FareQuote` plus `faresVersion`), `payment`, `bookedFor?` (`{ name, phone }`), `stops`, `offeredTo[]`, `skippedBy[]`, `requestedAt`, `acceptedAt`, `finishedAt`, `cancelReason`.
- `POST /v1/bookings` (passenger) `{ quoteId, optionIndex, payment: 'cash' | 'gcash', expectTotal?, bookedFor? }`:
  - the quote must be the caller's (`not_found` otherwise), unexpired (`quote_expired`, 409) and unused; using it is one atomic claim, so a double tap books once (`quote_used`, 409);
  - a passenger has at most one active ride (`active_ride_exists`, 409); active means requested, assigned, arrived, on_trip or awaiting_payment;
  - `expectTotal` differing from the quote's total gives `fare_changed` (409) with the quote, so the phone never books a price it didn't show;
  - limited to 10 bookings per 10 minutes per account.
- Every status change goes through one service, `transition(bookingId, event, actor, reason?)`:
  - it checks the move with core `nextStatus` (`not_allowed` 409, `wrong_actor` 403, `reason_required` 400);
  - it checks ownership: a passenger must own the ride, a driver must be its driver; anyone else gets `not_found`;
  - it updates the booking only if its status is still the one it read, so a race loses with `conflict` (409);
  - it writes a `BookingEvent { bookingId, from, to, event, actorId, actorKind, reason, at }`, frees seats where §5's seats come back, and sends `ride:updated` (the viewer's `BookingOut`) to the passenger and the driver.
- `BookingOut` carries `allowed`: the events the viewer may send now (core `allowedEvents`), so screens never guess which buttons to show. The passenger sees the driver's name, phone, plate, trike colour and rating; the driver sees the passenger's (or `bookedFor`) name and phone.
- Reads: `GET /v1/bookings/active` (the caller's active rides), `GET /v1/bookings/:id` (its passenger, its driver, or an admin), `GET /v1/bookings/history?before=` (the caller's final rides, 20 a page, newest first).
- Cancel: `POST /v1/bookings/:id/cancel { reason }` (passenger or driver), `POST /v1/admin/bookings/:id/cancel { reason }` (admin, audited). `GET /v1/admin/bookings?status=` and `GET /v1/admin/bookings/:id/events` let the admin replay a ride.

**Drivers live state**
- `DriverState` (one per driver): `online`, `lastSeenAt`, `location` (GeoJSON Point, 2dsphere), `accuracyM`, `zoneTodaId` (from core `driverZone` on every fix), `capacityTotal` (from the profile), `capacityUsed`, `soloBookingId`, `stopOrder[]`.
- `POST /v1/driver/online { online }`: going online needs an approved verification (`driver_unverified`, 403) and an open schedule. Going offline with an active ride gives `has_active_rides` (409).
- A fix `{ point, accuracyM }` arrives by the socket event `driver:location` or `POST /v1/driver/location`. Fixes less than 1 s after the last one are ignored. The server sets the zone, relays `ride:driver_location { bookingId, point }` to the passengers of the driver's assigned, arrived and on-trip rides, and runs the walk-in meter.
- An online driver not seen for 10 minutes is set offline by the sweep.

**Seats (new: counted atomically, never recomputed from the phone)**
- Seats taken: CLASSIC 1, GROUP `partySize`, SOLO the trike's `capacityTotal`, WALK_IN 1.
- Accepting reserves the seats with one conditional update on `DriverState` (`capacityUsed + seats ≤ capacityTotal`, no `soloBookingId`, and for SOLO `capacityUsed = 0`), then claims the booking with one conditional update (`status: requested`, no driver). If the claim loses, the seats are given back.
- Seats come back at drop-off and at cancel (from assigned or arrived; from on_trip by an admin). A SOLO ride's lock is cleared at the same moment.
- At every moment `capacityUsed` equals the seats of the driver's assigned, arrived and on-trip rides (tested).

**Dispatch**
- On booking and on every sweep, the server builds core `DriverState`s for online drivers within 3 km of the pickup (a `$near` query), drops drivers the schedule refuses and, for a GCash ride, drivers without a GCash number, and calls core `offerTargets`. `nextDropoff` is the first drop-off in the driver's stop list (below).
- Each new target gets `ride:offer` (the driver's `OfferOut`: pickup, drop-off, distance, fare total, kind, seats, TODA, expiry) and is added to `offeredTo`. A target is offered a ride once; one who skips (`POST /v1/bookings/:id/skip`) is never offered it again.
- `POST /v1/bookings/:id/accept` (driver): the driver must be online, verified and in `offeredTo` and not in `skippedBy` (`offer_gone`, 409, also when someone else won). The first accept wins; it snapshots the driver's GCash number onto the ride, so a later change can't redirect payment.
- When a ride leaves `requested`, every other offered driver gets `ride:offer_withdrawn { bookingId }`.
- `GET /v1/driver/offers` returns the caller's open offers, so an app that reconnects catches up.
- A ride still requested 5 minutes after booking is expired by the sweep (actor `system`) and the passenger is told.

**Stops (replace the old tasks)**
- Accepting adds a pickup stop and a drop-off stop: `{ id, kind: 'pickup' | 'dropoff', point, label, doneAt }`. Boarding marks the pickup done; drop-off marks the drop-off done. A drop-off is listed only after its pickup is done.
- `GET /v1/driver/stops` lists the open stops of the driver's active rides: the driver's own order first (`PUT /v1/driver/stops/order { stopIds }`, unknown ids ignored), then the rest nearest first.

**Walk-ins (kept: street passengers, regular fare, metered distance)**
- `POST /v1/walkins { point }` (driver, online): one walk-in passenger, one booking, starting at `on_trip` with event `walk_in`; it takes 1 seat (`no_seats`, 409, when full or solo-locked).
- While a walk-in is on trip, each accepted fix feeds core `classifyFix`, and kept fixes add their `legRoute` distance to `meterM`.
- `drop_off` prices it with core `quoteFare` (WALK_IN, `max(meterM, 1)` m) and saves the fare; the ride then waits for `confirm_paid` like any other. Walk-ins are cash only.
- A walk-in can't be cancelled by the driver (§4: once aboard, only an admin cancels).

**Payments (kept: cash or GCash; new: the driver's confirmation alone completes)**
- `payment`: `{ method, gcash: { number } | null, claimedAt, confirmedAt }`.
- `POST /v1/bookings/:id/paid` (passenger, GCash only, on_trip or awaiting_payment): sets `claimedAt` and tells the driver. It does not change the status.
- `confirm_paid` by the driver completes the ride and sets `confirmedAt`.
- `GET /v1/driver/earnings?from=&to=` sums `fare.total` of the driver's completed rides by Lucena day. It reads the saved total and never multiplies by seats.
- Changing the GCash number (new: needs an email code): `POST /v1/me/payout { gcashNumber }` sends a `change_payout` code; `POST /v1/me/payout/confirm { code }` applies it. `PATCH /v1/me` no longer accepts `payout` (`validation_failed`).

**Chat**
- One conversation per ride, between its passenger and its driver, from accept on. Messages are text, 1–1000 characters, after trimming.
- `GET /v1/bookings/:id/messages?before=` (participants and admins, 50 a page) and `POST /v1/bookings/:id/messages { text }` (participants only, 30 a minute).
- Sending is allowed while the ride is active and for 1 hour after it ends (`chat_closed`, 409). The other side gets `chat:message`.
- Walk-ins have no chat (no passenger account).

**Notifications and push**
- `Notification { accountId, kind, title, body, data, readAt, at }`. `notify()` stores it, emits `notification` on the socket and, when the account has no live socket, sends an Expo push to its saved tokens.
- Sent for: ride accepted, driver arrived, ride cancelled (to the other side), ride expired, payment claimed, report resolved or dismissed, appeal decided, discount decided, verification decided. Offers send a push (not a stored notification) only when the driver has no live socket.
- `GET /v1/notifications` (latest 50 and the unread count), `POST /v1/notifications/read { ids? }` (none means all). `POST /v1/me/push-tokens { token }`, `DELETE /v1/me/push-tokens { token }`; a token is `ExponentPushToken[…]`, at most 5 per account, newest kept.
- Push goes through Expo's push API with `fetch`; tests use a memory sender. A push failure never fails the request.

**Reports (kept: report a ride; statuses open, in progress, resolved, dismissed)**
- `POST /v1/reports { bookingId, kind, text? }` by the ride's passenger or driver. Kinds: `rude`, `unsafe_driving`, `overcharging`, `harassment`, `no_show`, `lost_item`, `other` (`other` needs text, up to 1000). One report per person per ride (`already_reported`, 409).
- Admins list them (`GET /v1/admin/reports?status=`) and move them to `in_progress`, `resolved` or `dismissed` with a note (`PATCH /v1/admin/reports/:id`, audited). The reporter is notified when it's resolved or dismissed.

**Appeals (kept: passenger or driver, ban or suspension; new: reachable while restricted)**
- Setting an account's status saves the reason on the account (`statusReason`).
- A restricted account's correct-password login still answers 403 `account_banned` / `account_suspended`, now with `{ reason, until?, appealToken }`. The `appealToken` is a 30-minute JWT with purpose `appeal`.
- `POST /v1/appeals { appealToken, text }` (public, text 10–2000) files an appeal; one pending appeal at a time (`appeal_pending`, 409). `POST /v1/appeals/status { appealToken }` shows the latest one.
- Admins list appeals (`GET /v1/admin/appeals?status=`) and decide them (`POST /v1/admin/appeals/:id/decision { decision: approved | rejected, note }`, audited). Approving sets the account active. Admin accounts can't appeal (`forbidden`).

**Ratings (kept: passengers rate drivers)**
- `POST /v1/bookings/:id/rating { stars: 1–5, comment? }` by the passenger of a completed ride, once (`already_rated`, 409), comment up to 500.
- The driver's profile keeps `rating: { sum, count }`, changed with one `$inc`; the shown rating is `sum / count` to one decimal, or none below 1 rating.

**Uploads (Cloudinary)**
- `POST /v1/uploads/sign { purpose }` where purpose is `id_photo`, `selfie`, `discount_id` or `gcash_qr` returns a signed upload: `{ cloudName, apiKey, timestamp, signature, folder, publicId, type }`. The folder is `todago/<purpose>/<accountId>`. ID photos, selfies and discount IDs are `authenticated` (private); GCash QR images are `upload`.
- The signature is Cloudinary's: SHA-1 of the sorted `key=value` pairs joined with `&`, followed by the API secret.
- `POST /v1/me/documents { purpose, publicId }` saves a reference only when the publicId is in that caller's folder (`bad_upload`, 400).
- An admin gets short-lived signed links to an account's private documents (`GET /v1/admin/accounts/:id/documents`).
- `CLOUDINARY_URL` (`cloudinary://key:secret@cloud`) is optional; without it the upload routes answer `uploads_disabled` (503).

**Sweep (replaces Agenda; new: one function, driven by the clock)**
- `runSweep(deps)` does, each run: offers for requested rides whose phase changed, expiry of rides requested for 5 minutes, offline for drivers not seen for 10 minutes, and once per Lucena day the discount expiry (approved discounts past `validUntil` become `none`, and the passenger is notified).
- The server runs it every 5 seconds. Tests call it with a moved clock. Every step is a conditional update, so a double run changes nothing.

## 14. Mobile app (stage 4)

One Expo app (SDK 58, Expo Router, NativeWind) for passengers and drivers. It reads the role from `/v1/me` and opens that side. Stage 6 adds "Try the demo" and the tours; stage 4 builds what they will plug into.

### Structure and testing

- `src/app/` holds screens only: `(auth)`, `(passenger)`, `(driver)`, `restricted`, plus `intro` and `download` gates in the root layout.
- `src/lib/` and each feature's `*.logic.ts` hold plain TypeScript with no React Native imports. Vitest tests it in node.
- Screens are checked by typecheck and by a full Android bundle (`expo export --platform android`).
- Maestro flows in `apps/mobile/.maestro/` cover sign-up, book, accept, ride, pay and cancel on two emulators. They run on the user's machine; this PC has no Android SDK.

### Talking to the API

- **Base URL:** `EXPO_PUBLIC_API_URL`, else `http://10.0.2.2:4000`, the host machine as the Android emulator sees it.
- **Typed client:** request and response types come from `@todago/contracts`. One `api` object has a method per route. Errors become `ApiFailure { status, code, extra }`; a dropped connection becomes code `network`.
- **Tokens:**
  - Kept in `expo-secure-store`.
  - A 401 `unauthenticated` triggers one refresh. Calls that fail together share that single refresh, then retry once.
  - If the refresh fails, the app signs out and returns to the welcome screen.
- **Server data:** React Query. A socket event updates the query it concerns:
  - `ride:updated` sets that booking.
  - `ride:offer` and `ride:offer_withdrawn` change the offer list.
  - `chat:message` adds to that chat.
  - `ride:driver_location` moves the trike.
- **Socket:** connects with the access token. After a token refresh it reconnects, and on every reconnect it re-reads the active ride.
- **Error messages:** every error code shown to a person has an English and a Filipino message. An unknown code shows a generic one.

### Look and motion

- **Brand:** tokens from `@todago/config` (§7) through NativeWind variables, in light and dark mode. Body text is Inter 400/500/600; display text is Montserrat 700/800.
- **UI kit** (`src/components/ui`): Screen, Text, Button (primary / secondary / danger / ghost, with a loading state), Input, Card, Sheet, Badge, Banner, Stepper, ListRow and Countdown.
  - Touch targets are at least 48 dp, and drivers' main buttons at least 56 dp.
  - Every pressable has an accessibility label.
- **Intro, "Drop & ripple":** Reanimated + react-native-svg. The pin drops with squash and bounce, the arrow pops in, a ripple spreads, then the letters rise.
  - It plays once per app open; a tap skips it; reduced motion skips it.
  - `GET /health` is called when the intro starts. If the server hasn't answered when the intro ends, the pin keeps floating (idle loop) with "Waking the server…" after 3 s. If the server still hasn't answered after 60 s, the app opens anyway, in offline mode.
- **Languages:** English and Filipino. The phone's language picks one on first open; it can be changed in settings. A test checks that both dictionaries have the same keys.

### Town pack on first open

- §10's store runs on the phone: `PackStorage` on `expo-file-system` (`Paths.document/pack/{live,staging}/`), and `sha256Hex` from `expo-crypto`.
- **First open with no pack:** a download screen shows the size, the progress and a retry. Booking needs the pack.
- **Every open:** `GET /v1/sync` checks for a newer pack, downloaded quietly. It is swapped in on the next open, never during a ride.
- The pack is loaded once (`loadPack`) and shared. Search, planning and the map read it on the phone.

### The map

- One wrapper, `features/map/MapView`, takes the same props in every implementation:
  - `centre`
  - `lines` (each with a coord list and a role: `route`, `alt` or `travelled`)
  - `markers` (pickup, drop-off, trike, me)
  - `onPress`
- Stage 4's implementation draws it with react-native-svg: the roads near the trip from the pack's graph, then the route line and the markers. It works offline in Expo Go.
- MapLibre (decision 0001) replaces it behind the same props once the phone test is done.

### Passenger

- **Home:** the map with "Where to?".
  - Search runs on the phone (`buildSearch`) over the pack's places, plus saved places (home, school, work), which are kept on the phone.
  - Pickup is the current GPS position, snapped by core. It can be changed by search.
- **Quote:**
  - `POST /v1/quotes` returns the server's price for each ride type (Classic, Group up to 5, Solo), with any discount shown ("Student −20%, was ₱25") and the TODA line.
  - Alternative routes appear as options.
  - A cash/GCash choice, then "Book ride".
- **Waiting:** "Finding a driver" with a cancel. If the ride expires, a "No driver yet" state offers Try again (a new quote and booking).
- **Live ride:**
  - One stepper for the five stages: Requested, Driver on the way, Driver arrived, On trip, Done.
  - A driver card (name, trike colour and plate, rating).
  - Chat, and call (the `tel:` link the API gives).
  - Cancel with a reason while it's allowed. The trike moves on `ride:driver_location`.
- **Pay:** cash or GCash, as booked. GCash shows the driver's number and an "I've paid" button (`POST /paid`).
- **Rate:** right after the ride, 1 to 5 stars and an optional comment. It can be skipped.
- **History:** paged, with each ride's fare and status.
- **Profile:** name and phone, discount ID (upload, then wait for review), saved places, language, dark mode (system / light / dark) and sign out.

### Driver

- **Home:**
  - An online toggle. It shows `GET /v1/driver/state`'s reason when going online is refused (not verified, schedule, no GCash for GCash rides).
  - The seats-used meter: "2 of 4 seats".
- **Position:**
  - While online, the phone sends a fix every 5 s, or every 20 m moved, whichever comes first.
  - It goes over the socket `driver:location` with an ack, and falls back to `POST /v1/driver/location`.
  - Stage 4 sends fixes only while the app is open (a demo). Background tracking is out of scope.
- **Offers:**
  - A card per offer: ride type, TODA line, pickup distance, drop-off, fare and seats.
  - A countdown to the offer's `expiresAt`, plus Accept and Skip. Expired cards disappear without any action.
  - A haptic tap when an offer arrives.
- **Stops:**
  - The ordered stop list with the next stop pinned, and each ride's next action as one big button: Arrived, Passenger on board, Dropped off, Cash received.
  - Drag-to-reorder is out of scope; up and down buttons call `PUT /v1/driver/stops/order`.
- **Walk-in:** two taps, "Walk-in" then "Start meter". The fare runs live (server `meterM` with core `quoteFare`), then "Drop off" ends it.
- **Earnings:** today, and the last 7 days.
- **History:** like the passenger's.
- **Profile:**
  - The GCash number, changed with an email code (the code shows on screen in demo mode).
  - Documents (ID photo, selfie, GCash QR), uploaded straight to Cloudinary with `/v1/uploads/sign`.
  - TODA invites, and the same settings as the passenger.

### Accounts

- Welcome, log in, register (passenger or driver), verify email, forgot and reset password. The resend button waits out the 60 s cooldown on screen.
- **Restricted:** a login refused as banned or suspended shows the reason and an appeal form, using the appeal token from the error.
- **Push:** `expo-notifications` registers a token with `POST /v1/me/push-tokens` when the phone allows it. It is removed on sign out. With no projectId (Expo Go), registration is skipped.
- **Offline:** a banner when the API can't be reached. Actions taken offline aren't queued in stage 4; the buttons say why they are disabled.

## 15. Admin website (stage 5)

One Vite + React 19 + Tailwind 4 site in `apps/admin`, with the same brand (§7) and the same "Drop & ripple" intro as the app. It talks only to the API; it holds no data of its own.

**Done when:** every admin action writes an audit row (a test drives each admin mutation and checks), and only a super admin can list, add or remove admins.

### API additions

- **`GET /v1/admin/stats`** (admin): `{ needsAction: { driverReviews, discountReviews, openReports, pendingAppeals }, today: { rides, completed, cancelled, fareTotal }, now: { driversOnline, activeRides } }`.
  - "Today" is the Lucena calendar day (UTC+8), by `requestedAt`. `fareTotal` sums `fare.total` of completed rides.
  - `openReports` counts `open` and `in_progress`. `pendingAppeals` counts `pending`.
- **`GET /v1/admin/live`** (admin): online drivers seen in the last 2 minutes with a position (`accountId, name, plate, trikeColor, point, capacityUsed, capacityTotal, lastSeenAt`), and active rides (`id, status, pickup, dropoff, driverAccountId`). Capped at 500 each. The site polls it every 5 s.
- **`GET /v1/admin/accounts`** (admin): `?q=&role=&status=&before=&todaId=`, 50 a page, newest first, with `nextBefore`. `todaId` keeps only that TODA's member drivers (the president picker).
  - `q` matches the start of the email, or any part of the profile name or phone, case-insensitive, with regex characters escaped. At most 80 characters.
  - Each row: `id, email, roles, status, statusReason, suspendedUntil, name, phone, createdAt`.
- **`GET /v1/admin/admins`** (super admin): every account holding `admin` or `superAdmin`, with its status.
- **`DELETE /v1/admin/admins/:id`** (super admin), audited `admin.removed`:
  - Removing yourself gives 409 `cannot_remove_self`. A target that isn't an admin gives 404.
  - Removing a super admin needs another active super admin to remain; otherwise 409 `last_super_admin`.
  - Removal bans the account with the reason "Removed by a super admin", signs it out everywhere and drops its sockets. The account row stays so audit rows still name their actor.
- **`GET /v1/admin/audit`** gains `?before=<id>&action=<prefix>&actorId=`, and each row gains `actor: { email, name } | null`.
- **CORS:** allows `PUT` (the schedule editor) and the `Range` header, and exposes `Content-Range`, `Accept-Ranges`, `Content-Length` and `ETag` so the map can read the pack's `map.pmtiles` across origins.
- **Audit coverage:** an "admin mutation" is any non-GET route whose rule names `admin` or `superAdmin` and neither `passenger` nor `driver`. A test lists them from the registry and, for each one, runs a fixture that makes the call succeed and checks an audit row with the caller as actor. A route with no fixture fails the test, so a new admin action can't ship unaudited.

### Signing in

- Email and password, then the second step (§12): `verify` asks for the 6-digit code; `setup` shows the secret (grouped in fours) and the `otpauth://` link to add it to an authenticator app, then asks for a code.
- An account without an admin role is refused on the site even when the password is right ("This site is for TODA-GO staff").
- **Tokens:** the access token lives in memory; the refresh token in `sessionStorage`, so closing the tab signs out. One shared refresh on a 401, as on the phone. A failed refresh returns to the sign-in page.
- **Base URL:** `VITE_API_URL`, else `http://localhost:4000`.

### Look

- **Brand:** tokens from `@todago/config` through the Tailwind preset; light and dark (system, light, dark), kept in `localStorage`. Montserrat 700/800 for headings, Inter for body text.
- **Intro:** the web "Drop & ripple" in SVG + CSS. Once per tab, a click skips it, `prefers-reduced-motion` skips it. `GET /health` is called when it starts; "Waking the server…" shows after 3 s; after 60 s the site opens anyway with an offline banner.
- **Layout:** a left rail (Dashboard, Live map, Verifications, Accounts, Appeals, Reports, TODAs, Schedule, Fares, Rides, Audit log, and Admins for super admins only) with counts on the queues, and the signed-in admin with sign out.
- **Every page** has a loading state, an empty state and an error state with retry. Every API error code shows a plain English message. The site is English only (staff tool).
- **Accessibility:** every control has a label, the focus ring is visible, and dialogs trap focus and close on Escape.

### Pages

- **Dashboard:** "Needs action" first (the four queue counts, each linking to its page), then today's rides, completed, cancelled and fares, then drivers online and active rides. Refreshes every 30 s.
- **Live map:** MapLibre GL with the pack's `map.pmtiles` (Protomaps basemap v4 layers: `earth`, `water`, `landuse`, `roads`, `buildings`, `places`) drawn in brand colours. Online drivers as trike dots (yellow or green by trike colour) and active rides as pickup–drop-off lines. Clicking a driver or ride opens its card. Polls `/v1/admin/live` every 5 s.
- **Verifications:** two tabs, drivers and discounts, oldest first. Each row opens the documents (signed links, which expire in 10 minutes; reopening fetches new ones) and Approve or Reject with an optional note.
- **Accounts:** search with role and status filters. Each row offers Suspend (a required reason and an end date in the future), Ban (a required reason) and Reactivate. Admin rows are only actionable for super admins, and your own row never is.
- **Appeals:** pending first; read the appeal text and the account's restriction, then Approve (restores the account) or Reject, with a note.
- **Reports:** filter by status; set In progress, Resolved or Dismissed with a note.
- **TODAs:** the list and a map. Create or edit a TODA (name, barangay, terminal by clicking the map, zone radius, active). Lines: draw a path by clicking points on the map (undo last point, clear), add named stops, mark the main line, save; delete with a confirm. Appoint a president from the TODA's member drivers. Invite a driver by account id.
- **Schedule:** the colour-day schedule as a week grid of segments (start, end, allowed: none, yellow, green, both), validated as the API does before saving.
- **Fares:** the version history (newest first, who made it, from when) and a "New version" form prefilled from the current one, with every field of `FareConfigSchema`, validated with the same schema before posting.
- **Rides:** filter by status; each ride opens its event replay (each step, who did it, when, why) and, while active, an admin cancel with a required reason.
- **Audit log:** newest first, 50 a page with "Older", filters by action prefix and actor; each row shows when, who, what and on which record, with its details.
- **Admins** (super admins only; others are sent to the dashboard): the list with status, "Add admin" (email, name, temporary password), and Remove with a confirm. Your own row has no Remove.

### Testing

- Vitest + jsdom + Testing Library. Logic files (`src/lib/**`, `*.logic.ts`) are tested directly; pages are rendered with a fake API.
- MapLibre needs WebGL, which jsdom lacks: the map component is replaced in page tests, and its style and GeoJSON builders are tested as plain functions.
- `pnpm --filter @todago/admin build` must pass.

## 16. Demo mode, sample data and tours (stage 6)

Two ways into the demo (design §2), and guided tours for passenger, driver and admin.

**Done when:** a stranger can open each app cold, take the tour and finish a ride without help, with or without the server. Tested as: the phone's demo server runs a passenger ride and a driver ride to `completed` in node with a moved clock and no network; the API, seeded in demo mode, finishes a demo passenger's ride with the bot driver by sweeps alone; and each tour script's targets exist on the screens they name.

### Sample data (`packages/demo`, `@todago/demo`)

Pure TypeScript, consumed as source like core, shared by the API seed and the phone's demo.
- **TODA lines (new, a ruling):** the plan said to reuse the route shapes from the old database, but §8 forbids connecting to it and no file in the old repos holds them. So six sample TODAs are built by `packages/demo/scripts/build-todas.ts`: each line is the road route (core `legRoute`, by distance) through real Lucena places from the town pack, simplified to within 8 m, and saved as `src/data/todas.json`. The terminals and stops are real places; the TODA names are invented (flowers and trees, e.g. "Sampaguita TODA"), so no real association is imitated.
- **People:** invented names, plates (`DMO 101`…) and `+63917000xxxx` phones.
- **Randomness:** one seeded generator (mulberry32), so the same seed gives the same data on every machine and in tests.
- **Trips:** `sampleTrips(pack, todas, now, opts)` makes past rides along the sample lines, priced with core `quoteTrip` at the default fares, dated over the 30 days before `now`, about 85% completed and 15% cancelled.
- **Driving:** `pointAlong(path, metres)` and `pathLengthM(path)`, used by the bot driver and the phone's simulated drivers. Demo speed is 10 m/s.
- **Tours:** the step picker (below) is shared by the phone and the admin site.

### Demo accounts on the server (`DEMO_MODE=true`)

- **Seed:** `seedDemo(deps)` fills the database with fixed ids, so a visitor's access token stays valid across a reset:
  - fares version 1; a schedule allowing both colours all week (so the schedule never blocks the demo);
  - the six TODAs and their lines;
  - the four demo logins: passenger (student discount, approved for a year), driver (approved, in the first TODA, with a GCash number), president (approved, president of the second TODA) and admin (an `admin`, not a super admin, with a fixed authenticator secret);
  - three bot drivers; twelve sample drivers (two waiting for review) and twelve sample passengers (two discounts waiting for review);
  - a month of ride history from `sampleTrips`, including rides for the demo passenger and driver, with events and some ratings;
  - three reports (open, in progress, resolved), two pending appeals (a suspended passenger and a banned driver), and a few audit rows by the demo admin.
- **Logins:** `passenger.demo@example.com`, `driver.demo@example.com`, `president.demo@example.com`, `admin.demo@example.com`, all with the password `demo-todago`. (`example.com` is reserved, so no real inbox is ever mailed.)
- **`GET /v1/demo`** (public): `{ logins: [{ role, email, password, name }] }` in demo mode; 404 `not_found` otherwise. Both login screens show these, with a tap to fill them in.
- **Codes on screen:** email codes already carry `demoCode` (§12). In demo mode, the demo admin's correct password answers `{ mfa: 'verify', mfaToken, demoCode }`, the current authenticator code, so the site can show it.
- **Protected demo logins (new: `demo_locked`, 403):** so one visitor can't lock out the next, the four demo logins can't be suspended, banned or removed, can't have their verification or discount decided, and can't reset their password (`forgot-password` still answers 200 but sends nothing). Everything else they do is undone by the nightly reset.
- **`MeOut.account.demo`:** true for the four demo logins, so the phone knows to use a pretend position in Lucena (below).
- **Bot driver:** a sweep step, in demo mode only:
  - A ride still `requested` 20 s after booking (`BOT_AFTER_MS`) is taken by a free bot: the bot goes online, is added to `offeredTo` and accepts through the normal accept, so seats, events and notifications are the real ones.
  - The bot starts at the nearest sample TODA terminal within 3 km of the pickup (else 400 m from it) and drives the road route to the pickup at 10 m/s. Each sweep sends its position as a normal fix, so the passenger's map and the admin's live map move.
  - At the pickup: `arrive`, then `board` 10 s later, then it drives the ride's route and sends `drop_off`.
  - Cash: `confirm_paid` 5 s after drop-off. GCash: once the passenger says they've paid, or 60 s after drop-off.
  - It greets the passenger in the chat once after accepting. After the ride it goes offline.
  - Its progress is kept in a `BotRun` record (one per ride), so a restart carries on. A ride cancelled meanwhile ends its run.
- **Nightly reset:** a sweep step, in demo mode only. At 03:00 Lucena time, once per Lucena day, every collection is emptied and the seed runs again; every socket is dropped. A demo database with no seed is seeded the same way on the first sweep.
  - **Guard (new):** it never wipes a database that has accounts but no demo seed marker. Switching `DEMO_MODE` on against a real database does nothing but log a warning.
- **Seed script:** `pnpm --filter @todago/api seed` runs the same seed against `MONGODB_URI`, with the same guard, and prints the logins.

### "Try the demo" on the phone

- **The town pack ships in the app:** the five files the phone reads (everything but `map.pmtiles`) and the manifest are bundled as assets (`.pak` files, copied by `pnpm --filter @todago/mobile bundle:pack`). On first open with no installed pack, the bundled copy is installed instead of downloaded. A test checks that the bundled files match `packs/lucena/manifest.json`. The download screen stays for the case where the install fails. Updates still arrive quietly through `/v1/sync`.
- **Entry:**
  - The welcome screen has "Try the demo"; it asks Passenger or Driver.
  - While the server is waking, the intro shows "Try the demo while you wait" when nobody is signed in, so the demo never waits.
  - Opens instantly, with no network.
- **A local stand-in for the server:**
  - `lib/demo/` holds a `DemoServer` in plain TypeScript (tested in node). It answers the same routes the app calls, with the same shapes and error codes, through a stand-in `fetch` that the app's session uses while the demo is on.
  - A stand-in live connection delivers the same events (`ride:updated`, `ride:offer`, `ride:offer_withdrawn`, `chat:message`, `ride:driver_location`).
  - Tokens stay in memory and are never saved.
  - Routes the demo doesn't serve (sign-in, uploads, appeals) answer 403 `demo_only`, which the app explains.
- **Sample data on the phone:** the six TODAs, the demo person (passenger "Bea Santos" with an approved student discount, or driver "Rico Mendoza" in Sampaguita TODA) and a month of history from `sampleTrips`, dated from today.
- **Pretend position:** the demo passenger stands at a fixed point on Sampaguita TODA's main line. The demo driver starts at its terminal and moves only as the demo moves them.
  - Server demo logins use the same pretend position when the phone's own position is outside Lucena or unknown. The driver's position is sent as normal fixes every 5 s.
- **Passenger demo:**
  - Quotes use core `quoteTrip` and `matchToda` on the phone, with the demo discount.
  - Booking starts a simulated driver who accepts after 6 s, greets in the chat, and drives the real road route from the nearest sample terminal to the pickup at 10 m/s, sending its position every second.
  - It then arrives, boards 4 s later, drives the ride's route and drops off.
  - Cash: paid 3 s after drop-off. GCash: 2 s after "I've paid".
  - Each passenger message gets one short canned reply.
- **Driver demo:**
  - Going online starts simulated passengers. The first request comes 3 s after going online, then one every 20 s, while the driver has free seats and fewer than 2 open offers. Each request is between two points on the driver's TODA lines.
  - Offers expire like real ones (5 minutes).
  - After accepting, the driver's trike drives itself to the next open stop at 10 m/s. The buttons work as on the server.
  - A GCash passenger says they've paid 2 s after drop-off.
  - A walk-in drives along the TODA's main line, so the meter runs; "Drop off" prices it with core `quoteFare` on `meterM`.
  - Earnings sum the demo's completed rides and the sample history.
- **Banner and leaving:** a banner reads "Demo — nothing leaves this phone", with "Leave demo". Leaving stops the timers, drops the demo server, clears the cached data and returns to the welcome screen. Closing the app also ends the demo, since nothing is saved.

### Tours

- **A script is a list of steps** `{ id, target, text }` (the admin's also has `path`). A step shows a dimmed background with a cut-out around its target, the text, and Next and Skip.
- **Step picker (shared):** `tourStep(script, from, visible)` returns the first step at or after `from` whose target is showing, or null.
  - Next moves `from` past the step shown.
  - A step whose target never shows before a later step is shown is skipped. So one script works on every screen size, and a step waits for its screen (the quote sheet, the ride screen).
  - Skip, or passing the last step, ends the tour and marks it seen.
- **Phone:**
  - Targets are wrapped in `TourTarget id=…`, which reports its on-screen box while a tour runs.
  - The passenger tour covers: Where to, ride types, the fare and discount, payment, Book, the ride stepper, the driver card and chat, and paying.
  - The driver tour covers: going online, the TODA zone and seats, an offer, the next-action button, the stop list, walk-ins and earnings.
  - The driver's status card now names the TODA zone the server put them in.
- **Admin site:** targets carry `data-tour=…`. The admin tour goes to each step's page itself: the dashboard's queues, the live map, a driver review, the discount tab, the TODA line editor, fares, and the audit log. A target that doesn't appear within 2 s is skipped.
- **When it's offered:**
  - Phone: on first open, after the intro, the welcome screen offers the tour once ("Take the tour" starts the passenger demo with its tour; "Not now"). Entering the demo starts that side's tour unless it was finished or skipped before.
  - Admin site: after the first sign-in.
  - Both: "How TODA-GO works", in the phone's settings and in the admin's rail, starts it again at any time.
- **Text:** the phone's tour text is in English and Filipino; the admin's is English.
