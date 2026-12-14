# TODA-GO rules spec (stages 0 and 1)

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
  - pnpm (via corepack) workspaces + Turborepo
  - TypeScript strict, Vitest, Node 24
  - `apps/api`: Express 5
  - `apps/admin`: Vite + React + Tailwind 4
  - `apps/mobile`: Expo, latest stable SDK, with NativeWind
  - `packages/core`: pure TypeScript, consumed as source
  - `packages/config`: shared tsconfig and brand tokens
  - `packages/contracts`: added in stage 2, when the first API schema exists
