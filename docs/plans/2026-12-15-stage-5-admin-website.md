# Stage 5: Admin Website Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the staff website in `apps/admin`: sign-in with the second step, dashboard, live map, review queues, accounts, appeals, reports, TODA and line editor, schedule, fares history, rides replay, audit log and admin management. Plus the API endpoints it needs, with every admin action audited.

**Architecture:**
- The API gains stats, live, account search, admin list and removal, and audit filters. A registry-driven test proves every admin mutation writes an audit row.
- The site is a thin React app. Logic (session, client, formatters, map builders, form checks) lives in `src/lib/**` and `*.logic.ts` and is tested directly. Pages get the API through a context, so tests pass a fake.
- React Query holds server data; React Router 7 (library mode) routes.

**Tech Stack:** Vite 8, React 19, Tailwind 4 with the shared preset, react-router 7, @tanstack/react-query 5, maplibre-gl 5 + pmtiles 4, `@todago/contracts`. Tests: Vitest 3 + jsdom + Testing Library (+ user-event).

**Spec:** `docs/spec/rules.md` §15 (with §7, §12, §13).

## Global Constraints

- Never `git push`. Commit on main.
- The old repos (`toda-go/Backend`, `Frontend`, `WebAdmin`) are read-only.
- Erasable TypeScript only: no enums, no parameter properties, `import type` for types.
- Python file edits use `newline='\n'`.
- Colours come only from the Tailwind preset / `@todago/config` tokens; the map style reads the same tokens.
- Every API error code shown goes through `errorText(code)`; unknown codes get a generic line.
- Every control has a label; dialogs close on Escape and trap focus.
- API base URL: `VITE_API_URL`, else `http://localhost:4000`.

## Review Focus

1. **Two super admins remove each other at the same moment.** Expected: at least one super admin remains active; one call gets `last_super_admin`. Tested in Task 1 (conditional update, not read-then-write).
2. **Account search with regex characters** (`a.b*`, `(`, a 500-char string). Expected: literal match, no 500, over-long `q` is a 400. Tested in Task 1.
3. **A refresh token expires while the admin has the site open, with several queries in flight.** Expected: one refresh attempt, then the sign-in page, no loop. Tested in Task 3.
4. **A non-admin account signs in on the site** (the API answers a passenger login with tokens, not the second step). Expected: refused with the staff message, tokens dropped. Tested in Task 4.
5. **The fares form gets a value the schema rejects** (negative fare, percent 150, empty `appliesTo` with discounts on is allowed). Expected: field errors shown, nothing posted. Tested in Task 9.

---

### Task 1: API: stats, live, account search, admins list and removal, audit filters, CORS

**Files:**
- Create: `apps/api/src/modules/admin/admin.routes.ts` (stats, live, accounts), `apps/api/test/admin/admin.test.ts`
- Modify: `apps/api/src/modules/auth/mfa.routes.ts` (admins list and removal next to admin creation), `apps/api/src/lib/audit.ts` (filters, actor), `apps/api/src/modules/accounts/review.routes.ts` (audit query), `apps/api/src/lib/cors.ts`, `apps/api/src/app.ts`, `packages/contracts/src/admin.ts` (new) + `index.ts`, `AuditOut` in `me.ts`

**Interfaces:**
- Produces (contracts `admin.ts`): `StatsOut`, `LiveOut { drivers: LiveDriverOut[]; rides: LiveRideOut[] }`, `AccountRowOut`, `AccountsOut { items; nextBefore: string | null }`, `AdminRowOut { id, email, name, roles, status, createdAt }`, `AuditOut.actor: { email: string; name: string | null } | null`.
- Routes exactly as spec §15 "API additions".

**Steps:**
- [ ] Write `test/admin/admin.test.ts`:
  - stats: seeds 1 pending driver review, 1 pending discount, 1 open + 1 in_progress + 1 resolved report, 1 pending appeal, rides today (1 completed with fare total 30, 1 cancelled) and one yesterday (Lucena day) → exact counts; `fareTotal` 30.
  - live: an online driver seen 1 min ago with a position is listed; one seen 3 min ago and one offline are not; an `assigned` ride is listed, a `completed` one isn't.
  - accounts: `q` by email prefix, by name part, by phone; `q='a.b*('` gives 200 and no rows; `q` of 81 chars gives 400; `role` and `status` filters; paging with `before` returns the next 50 and `nextBefore` null at the end.
  - admins: list as super admin includes both roles; DELETE self → 409 `cannot_remove_self`; DELETE a passenger → 404; DELETE an admin → banned, refresh tokens revoked, audit `admin.removed`; with two super admins A and B, A removes B → ok; then B's token is refused; Review Focus 1: two super admins each removing the other in parallel → exactly one succeeds, one 409 `last_super_admin` (or 403/401 because the remover was just banned), and one super admin remains active.
  - audit: `before` pages, `action=driver.` filters by prefix (escaped), `actorId` filters, rows carry `actor.email`.
  - CORS: preflight from an allowed origin lists `PUT` and `Range`; a GET exposes `Content-Range`.
- [ ] Run; watch them fail. Implement. The removal uses a conditional update: ban the target only if `{ _id, status: 'active' }` and, for a super admin target, only when `countDocuments({ roles: 'superAdmin', status: 'active', _id: { $ne: target } }) >= 1`, re-checked after the update and rolled back (status restored) if the count fell to 0. Run; pass. Run the roles matrix. Commit.

### Task 2: API: audit coverage over every admin mutation

**Files:**
- Create: `apps/api/test/admin/audit-coverage.test.ts`

**Interfaces:**
- Consumes: the registry's `list()`, `seedAccount`, existing helpers.
- Produces: `adminMutations(list)` (in the test file): the non-GET routes whose rule names `admin` or `superAdmin` and neither `passenger` nor `driver`.

**Steps:**
- [ ] Write the test: a `FIXTURES: Record<'METHOD path', (t) => Promise<{ status: number; actor: string }>>` table, one entry per admin mutation (16 today plus Task 1's DELETE: admins create/remove, driver verification, discount decision, account status, TODA create/patch, line create/patch/delete, president, invites as admin, fares, schedule, booking cancel, report patch, appeal decision). For each mutation: the fixture makes the call succeed (2xx), then `AuditLog.countDocuments({ actorId })` is at least 1 more than before. A test asserts every mutation has a fixture and every fixture names a live route.
- [ ] Run. Any route that doesn't audit fails here: add the audit call (RED→GREEN), ledger which. Commit.

### Task 3: Admin rig, API client and session

**Files:**
- Create: `apps/admin/src/lib/env.ts`, `src/lib/api/{http,session,client}.ts`, `src/lib/errors.ts`, `src/lib/format.ts`, `apps/admin/vitest.config.ts` (jsdom, setup file), `test/setup.ts`, `test/session.test.ts`, `test/format.test.ts`
- Modify: `apps/admin/package.json` (deps), `tsconfig.json` if needed

**Interfaces:**
- Produces:
  - `apiBase(fromEnv?: string): string`
  - `ApiFailure { status; code; extra }`, `createSession(store: TokenStore, fetchImpl)` with `request<T>(method, path, body?, opts?)`, `signIn(tokens)`, `signOut()`, `restore()`, `current()`, `subscribe(fn)`; one shared refresh on 401 `unauthenticated`; failed refresh → `signOut()` + `ApiFailure(401,'signed_out')`; network → `ApiFailure(0,'network')`.
  - `sessionTokenStore`: access token in memory, refresh token in `sessionStorage` key `todago.admin.refresh`.
  - `createApi(session)`: methods `login, mfa, logout, me, stats, live, accounts, setStatus, reviews, decideDriver, decideDiscount, documents, appeals, decideAppeal, reports, patchReport, todas, toda, createToda, patchToda, addLine, patchLine, deleteLine, setPresident, invite, schedule, putSchedule, fares, currentFares, postFares, bookings, booking, bookingEvents, cancelBooking, audit, admins, createAdmin, removeAdmin, health`.
  - `type Api = ReturnType<typeof createApi>`
  - `errorText(code: string): string`; `peso(n)`, `when(iso)` (Lucena time, `en-PH`), `ago(iso, now)`.

**Steps:**
- [ ] Tests: three parallel 401s → one refresh, all resolve; failed refresh → `signed_out`, `current()` null, refresh token removed from storage (Review Focus 3); 409 `{error:'conflict'}` → `ApiFailure`; fetch rejection → `network`; `restore()` with a stored refresh token refreshes once; `errorText('last_super_admin')` is specific, unknown is generic; `when('2026-12-14T08:00:00Z')` shows 4:00 PM.
- [ ] RED, GREEN. Commit.

### Task 4: Sign-in, intro, shell and routing

**Files:**
- Create: `src/lib/auth.logic.ts`, `src/lib/theme.ts`, `src/lib/intro.logic.ts`, `src/app/ApiContext.tsx`, `src/app/router.tsx`, `src/app/Shell.tsx`, `src/pages/Login.tsx`, `src/components/{Intro,ui}.tsx`, `test/auth.test.ts`, `test/login.test.tsx`, `test/shell.test.tsx`
- Modify: `src/App.tsx`, `src/main.tsx`, `src/index.css`

**Interfaces:**
- Produces:
  - `loginStep(out): 'verify' | 'setup' | 'not_staff'`, `isStaff(roles)`, `isSuper(roles)`, `groupSecret(s)` (`ABCD EFGH …`)
  - `introPhase(elapsedMs, serverUp): 'playing' | 'waiting' | 'waking' | 'done' | 'offline'` (intro 1800 ms, "waking" from 3 s, "offline" at 60 s)
  - `<ApiProvider api session>` and `useApi()`; `<RequireStaff>` and `<RequireSuper>` guards; nav items with `superOnly`.
  - UI kit in `components/ui.tsx`: `Button`, `Field`, `Card`, `Badge`, `Dialog` (Escape, focus trap), `Empty`, `ErrorBox` (retry), `Spinner`, `PageHeader`.
- **Steps:**
- [ ] Tests: `loginStep` for each answer; a passenger login answering with tokens → `not_staff` and the page shows "This site is for TODA-GO staff" and calls `signOut` (Review Focus 4); verify flow posts the code and lands on the dashboard; setup shows the grouped secret and the otpauth link; `introPhase` boundaries; the shell hides "Admins" for a plain admin and shows it for a super admin; `/admins` as a plain admin redirects to `/`.
- [ ] RED, GREEN. Commit.

### Task 5: Dashboard and live map

**Files:**
- Create: `src/pages/Dashboard.tsx`, `src/pages/LiveMap.tsx`, `src/features/map/{map.logic.ts,MapCanvas.tsx}`, `test/map.test.ts`, `test/dashboard.test.tsx`
- Modify: `apps/admin/package.json` (maplibre-gl, pmtiles)

**Interfaces:**
- Produces:
  - `mapStyle(pmtilesUrl: string, mode: 'light' | 'dark'): StyleSpecification` (source `town`, layers for `earth`, `water`, `landuse`, `roads`, `buildings`, `places`, colours from tokens)
  - `driversGeo(drivers: LiveDriverOut[]): FeatureCollection<Point>`, `ridesGeo(rides): FeatureCollection<LineString>`
  - `<MapCanvas style center zoom layers onClick onMapClick>`: the one MapLibre wrapper; tests mock this module.
  - `packMapUrl(base)`: `${base}/packs/lucena/map.pmtiles`

**Steps:**
- [ ] Tests: `mapStyle` has one vector source of `pmtiles://` url and a layer for each of the six source layers; dark mode changes the earth colour; `driversGeo` keeps coordinates and colours by trike colour; `ridesGeo` skips rides without a drop-off; the dashboard shows the four queue counts as links to their pages and today's totals from a fake `stats`.
- [ ] RED, GREEN. Commit.

### Task 6: Verifications and accounts

**Files:**
- Create: `src/pages/Verifications.tsx`, `src/pages/Accounts.tsx`, `src/features/accounts/status.logic.ts`, `test/status.test.ts`, `test/verifications.test.tsx`, `test/accounts.test.tsx`

**Interfaces:**
- Produces: `statusActions(row, me): ('suspend'|'ban'|'reactivate')[]` (none for yourself; none for admin rows unless `me` is super), `checkStatusForm(form, now): Record<string,string>` (reason required; suspend's `until` after now).

**Steps:**
- [ ] Tests: `statusActions` matrix; `checkStatusForm` errors; approving a driver calls `decideDriver(id, {decision:'approved'})` and removes the row; "Documents" opens a dialog with the signed links; suspending posts `{status:'suspended', reason, until}`.
- [ ] RED, GREEN. Commit.

### Task 7: Appeals and reports

**Files:**
- Create: `src/pages/Appeals.tsx`, `src/pages/Reports.tsx`, `test/moderation.test.tsx`

**Steps:**
- [ ] Tests: appeals list shows the text; Approve posts the decision with the note; reports status filter refetches with the status; setting Resolved posts `{status:'resolved', note}`.
- [ ] RED, GREEN. Commit.

### Task 8: TODAs, lines and schedule

**Files:**
- Create: `src/pages/Todas.tsx`, `src/pages/Schedule.tsx`, `src/features/todas/line-draft.logic.ts`, `src/features/schedule/schedule.logic.ts`, `test/line-draft.test.ts`, `test/schedule.test.ts`, `test/todas.test.tsx`

**Interfaces:**
- Produces:
  - `type LineDraft = { name; path: [number,number][]; stops: {name; point}[]; isMain }`; `addPoint`, `undoPoint`, `clearPath`, `addStop`, `removeStop`, `draftErrors(d)` (uses `LineBody.safeParse`)
  - `emptyWeek()`, `addSegment(week, day)`, `scheduleErrors(week)` (uses `ScheduleBody.safeParse`, keyed `day.index.field`)

**Steps:**
- [ ] Tests: drafting points and undo; a one-point path gives "A line needs at least 2 points"; schedule overlap-free check via the schema (start after end errors on `end`); saving a TODA posts `TodaBody` fields; appointing a president posts `{driverAccountId}`.
- [ ] RED, GREEN. Commit.

### Task 9: Fares and rides

**Files:**
- Create: `src/pages/Fares.tsx`, `src/pages/Rides.tsx`, `src/features/fares/fares.logic.ts`, `test/fares.test.ts`, `test/fares-page.test.tsx`, `test/rides.test.tsx`

**Interfaces:**
- Produces: `fareErrors(config): Record<string,string>` (via `FareConfigSchema.safeParse`, keyed by path), `fareDiff(a, b): string[]` (changed paths, for the history row).

**Steps:**
- [ ] Tests: Review Focus 5 (negative base fare and percent 150 give field errors, `postFares` not called); `fareDiff`; the history lists newest first; a ride opens its event replay; cancelling requires a reason and posts it.
- [ ] RED, GREEN. Commit.

### Task 10: Audit log and admins

**Files:**
- Create: `src/pages/Audit.tsx`, `src/pages/Admins.tsx`, `test/audit-page.test.tsx`, `test/admins.test.tsx`

**Steps:**
- [ ] Tests: audit shows actor email and action; "Older" requests `before=<last id>`; the action filter passes `action`; admins page lists rows, has no Remove on your own row, Remove confirms then calls `removeAdmin`, "Add admin" posts email, name and password.
- [ ] RED, GREEN. Run `pnpm --filter @todago/admin build` and `pnpm -r typecheck`. Commit.
