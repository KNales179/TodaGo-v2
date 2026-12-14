# TODA-GO rules spec (stages 0 to 2)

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
- **Deferred to stage 3:** the trike colour-day schedule filter, because its data shape comes with the admin's schedule model.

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

**Background jobs:** none is needed in stage 2 (expired codes, reset tokens and refresh tokens are removed by MongoDB TTL indexes). The job runner arrives in stage 3 with dispatch timers.
