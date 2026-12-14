# TODA-GO stage 2: offline pack, trip planning, API foundations — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:**
- `packages/core` can download, check and swap in the Lucena pack on any platform.
- `packages/core` plans tricycle trips with alternatives and a road-following meter, exactly like Sakto.
- `apps/api` has working accounts, logins, email codes, admin two-step login, profiles, TODAs, versioned fares, a sync check, pack hosting and authenticated sockets. Every route is guarded by a declared rule.

**Architecture:**
- Core stays pure TypeScript. The pack store takes its storage and hashing as parameters, so the phone (Expo) and the tests plug in their own.
- The API is Express 5 + Mongoose. Each feature lives in its own folder under `src/modules/<name>/`, with routes, service, model and tests together.
- Routes are declared through one registry that carries each route's rule. Startup refuses any route not in the registry.
- Request and response schemas live in a new `packages/contracts` (Zod), so the admin and the app reuse them later.

**Tech Stack:**
- Node 24 type stripping, Express 5.3.0, Mongoose 9.13.4, Zod 4.6.7, jose 6.3.1
- Socket.IO 4.8.4, express-rate-limit 8.7.6
- Tests: Vitest 3.2.7, supertest, mongodb-memory-server 12.0.0, socket.io-client 4.8.4
- Everything is pure JavaScript: no native binaries, because Windows Application Control blocks unsigned ones.

**Spec:** `docs/spec/rules.md`, sections 10–12 (and sections 1–9 for the core rules). Design: `docs/rebuild-plan/index.html`.

## Global Constraints

- **Repo:** `C:\Users\sinum\Desktop\Projects\toda-go\todago\`.
  - Commit locally on `main`. **Never `git push`**: the user pushes.
  - Never modify the old repos under `toda-go/Backend`, `toda-go/Frontend` or `toda-go/WebAdmin`.
- **Versions:** pin exact (no `^`). Packages export source (`"exports": { ".": "./src/index.ts" }`). Imports use `.ts` extensions.
- **The API runs with Node type stripping:**
  - Only erasable syntax: no `enum`, no parameter properties, no `namespace`.
  - Type-only imports use `import type`.
- **Core:** no Node or browser APIs. The only runtime dependency is `minisearch`.
- **Ported code** comes only from Sakto at `C:\Users\sinum\Desktop\Projects\Sakto` (commit f5d18fe), unchanged except where spec section 10 or 11 says otherwise.
- **Commits:** every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Files:** no file over about 300 lines.

## Review Focus

1. **A refresh token presented twice** (a replay or a double tap) must revoke the whole family, so neither token works afterwards. Test: Task 5, `reusing a refresh token revokes its family`.
2. **A banned account holding a still-valid 15-minute access token** must be refused on its next request and on its socket. Tests: Task 7, `ban applies to an existing access token`; Task 10, `banning disconnects the socket`.
3. **An email typed with capitals or spaces** (`" Ana@Mail.com "`) must reach the same account at register, login and forgot password. Test: Task 5, `email is matched case- and space-insensitively`.
4. **A pack download where the manifest changes mid-way, or a file comes back short,** must leave the installed pack untouched and the staging area empty. Test: Task 1, `a short file throws and leaves the installed pack alone`.
5. **A `PATCH /v1/me` body that tries to set `roles`, `status`, `isPresident` or `verification`** must not change them. Test: Task 7, `me patch ignores protected fields`.

---

## File structure

```
packages/core/src/pack/store.ts           download, check, staged swap (Sakto store.ts, pluggable)
packages/core/src/trip/plan-trip.ts       loadPack, planTrip, legRoute (Sakto router.worker logic)
packages/core/src/trip/plan-watch.ts      PlanWatch (Sakto trip/plan.ts)
packages/core/src/trip/track.ts           TripTracker, classifyFix (Sakto trip/track.ts)
packages/core/src/trip/quote-trip.ts      quoteTrip now prices every option
packages/contracts/src/{index,common,auth,me,todas,fares,sync}.ts
apps/api/src/config.ts                    loadConfig(env)
apps/api/src/lib/{errors,rules,db,mailer,password,tokens,totp,codes,audit,phone}.ts
apps/api/src/modules/auth/                register, login, refresh, logout, codes, reset, mfa
apps/api/src/modules/accounts/            account + profiles models, /v1/me, admin reviews, status
apps/api/src/modules/todas/               todas, lines, presidents, invites, /v1/todas/pack
apps/api/src/modules/fares/               versioned FareConfig
apps/api/src/modules/sync/                /v1/sync and /packs static
apps/api/src/realtime/socket.ts           Socket.IO auth, rooms, emitToAccount
apps/api/src/app.ts  server.ts            wiring
apps/api/scripts/create-superadmin.ts
apps/api/test/helpers/{db,app}.ts         in-memory MongoDB, app factory, loginAs(role)
```

### Task 1: Pack download in core

**Files:**
- Create: `packages/core/src/pack/store.ts`
- Create: `packages/core/test/pack/store.test.ts`
- Create: `packages/core/test/pack/memory-storage.ts`
- Modify: `packages/core/src/index.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface PackManifest { town: string; version: number; builtAt: string; osmDate: string; files: Record<string, { bytes: number; sha256: string }>; notes: string[] }
  export type PackArea = 'live' | 'staging'
  export interface PackStorage { read(area: PackArea, name: string): Promise<Uint8Array | null>; write(area: PackArea, name: string, bytes: Uint8Array): Promise<void>; clear(area: PackArea): Promise<void> }
  export interface PackDeps { storage: PackStorage; sha256Hex: (b: Uint8Array) => Promise<string>; fetchImpl?: typeof fetch; onProgress?: (f: number) => void; onFile?: (name: string) => void }
  export const FRESH = 'fresh'
  installedPack(storage): Promise<PackManifest | null>
  fetchManifest(base, fetchImpl?): Promise<PackManifest>
  packBytes(m): number
  downloadPack(base, deps & { manifest?: PackManifest }): Promise<PackManifest>
  checkUpdate(base, deps): Promise<PackManifest | null>
  deletePack(storage): Promise<void>
  readPackFile(storage, name): Promise<Uint8Array | null>   // reads from live
  ```

- [ ] **Step 1: Write the tests.**
  - Port Sakto's `tests/pack/store.test.ts` (6 tests). Replace `FakeCaches` with a `MemoryStorage` (a `Map` per area) and `caches:` with `storage:`. Pass `sha256Hex` built on `node:crypto` `createHash('sha256')`.
  - The first test's "manifest last" check becomes: `MemoryStorage` records write order, and the last `live` write is `manifest.json`.
  - Add `a short file throws and leaves the installed pack alone`: the server returns `files[name].slice(1)` for `map.pmtiles`. Expect a rejection matching `/map\.pmtiles/`, the installed version still 1, and staging empty.
- [ ] **Step 2: Run** `pnpm --filter @todago/core test pack`. Expected: FAIL, the module is not found.
- [ ] **Step 3: Implement `store.ts`.**
  - Port Sakto's `src/pack/store.ts`, with Cache Storage replaced by `PackStorage` and WebCrypto by `sha256Hex`.
  - `installedPack` reads and parses `live/manifest.json`.
  - Keep the streaming reader, the size check before the hash, the staging clear in `finally`, and the manifest written last.
- [ ] **Step 4: Run** the same command. Expected: 7 pass. Then `pnpm --filter @todago/core typecheck` exits 0.
- [ ] **Step 5: Export from core and commit:** `feat(core): offline pack download with staged swap (from Sakto)`.

### Task 2: Trip planning like Sakto (tricycle routes, alternatives, meter)

**Files:**
- Create: `packages/core/src/trip/plan-trip.ts`, `plan-watch.ts`, `track.ts`
- Modify: `packages/core/src/trip/quote-trip.ts`, `packages/core/src/index.ts`
- Test: `packages/core/test/trip/plan-trip.test.ts`, `plan-watch.test.ts`, `track.test.ts`, `quote-trip.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface LoadedPack { graph: Graph; snapIndex: SnapIndex; rings: Ring[]; name: (wayId: number) => string | null }
  loadPack(files: { roadsBin: ArrayBuffer; boundary: Ring[]; roadNames?: RoadNames | null }): LoadedPack
  export interface WayToGo { distanceM: number; coords: LngLat[]; via: string | null }
  export type TripPlan = { kind: 'route'; distanceM: number; coords: LngLat[]; pickup: LngLat; dropoff: LngLat; options: WayToGo[] } | { kind: 'outside' } | { kind: 'no-road' } | { kind: 'no-route' }
  planTrip(pack, from: LngLat, to: LngLat): TripPlan
  legRoute(pack, from, to): { distanceM: number; coords: LngLat[] }
  quoteTrip(pack, from, to, fare: Omit<FareInput,'distanceKm'>):
    { ok: true; options: { route: WayToGo; quote: FareQuote }[] } | { ok: false; error: 'outside' | 'no_road' | 'no_route' | 'invalid_distance' | 'invalid_party_size' }
  PlanWatch, OFF_PLAN_M, OFF_PLAN_FIXES, TripTracker, classifyFix, acceptFix, MAX_ACCURACY_M, MAX_SPEED_MS, type Fix, type FixKind
  ```
- Consumes: `route`, `routeOptions`, `snap`, `snapPickup`, `buildSnapIndex`, `decodeGraph`, `nameLookup` and `pointInBoundary` (already in core).

- [ ] **Step 1: Write the tests.**
  - Port Sakto's `tests/trip/plan.test.ts` and `tests/trip/track.test.ts` unchanged, except for import paths.
  - In `plan-trip.test.ts`, load the real pack from `../../../../packs/lucena` (the same loading as `lucena-pack.test.ts`) and test:
    - `outside Lucena`: `[121.0, 14.6]` to the centre gives `{ kind: 'outside' }`.
    - `a trip across town has the usual route first and at most 2 alternatives`: the centre `[121.6172, 13.9318]` to `[121.6000, 13.9500]` gives `kind: 'route'` and 1–3 options. `options[0].distanceM` equals `distanceM`, and every option's coords start at `pickup`.
    - `legRoute falls back to a straight line when no road is near`: two points in the sea at `[121.70, 13.85]` and `[121.71, 13.85]` give `coords.length === 2`.
  - In `quote-trip.test.ts`, change the assertions to `options[0].quote` and add `prices every option`: every option's `quote.distanceKm` equals `route.distanceM / 1000`.
- [ ] **Step 2: Run** `pnpm --filter @todago/core test trip`. Expected: FAIL (the modules are missing and `options` is undefined).
- [ ] **Step 3: Implement.**
  - `plan-trip.ts`: the `route` and `leg` branches of Sakto's `handleRouterRequest`, as plain functions. Leave out the fetch-based loading and the worker messaging.
  - `plan-watch.ts` and `track.ts`: Sakto's files. Change `LonLat` to core's `LngLat` and nothing else.
  - `quoteTrip` calls `planTrip` and maps `outside`, `no-road` and `no-route` to `outside`, `no_road` and `no_route`. It returns the first fare error if any option fails.
  - Update the callers of `loadPack` in tests (they pass `{ roadsBin, boundary }`).
- [ ] **Step 4: Run** `pnpm --filter @todago/core test && pnpm --filter @todago/core typecheck`. Expected: all pass, exit 0.
- [ ] **Step 5: Commit:** `feat(core): Sakto trip planning with alternatives, plan watch and meter`.

### Task 3: Contracts package and the API skeleton (config, errors, rule registry, test harness)

**Files:**
- Create: `packages/contracts/{package.json,tsconfig.json,vitest.config.ts,src/index.ts,src/common.ts}`, `packages/contracts/test/common.test.ts`
- Create: `apps/api/src/config.ts`, `src/lib/errors.ts`, `src/lib/rules.ts`, `src/lib/db.ts`, `src/lib/mailer.ts`
- Create: `apps/api/test/helpers/db.ts`, `test/helpers/app.ts`, `test/config.test.ts`, `test/rules.test.ts`
- Modify: `apps/api/src/app.ts`, `apps/api/package.json`, `apps/api/.env.example`, `apps/api/test/health.test.ts`

**Interfaces:**
- Produces (contracts):
  - `LngLatSchema`: a tuple of finite numbers, lng in [-180, 180], lat in [-90, 90].
  - `EmailSchema`: trims and lowercases.
  - `PasswordSchema`: 8–128 characters.
  - `PhoneSchema`: accepts `09XXXXXXXXX` or `+639XXXXXXXXX` and outputs `+639XXXXXXXXX`.
  - `ObjectIdSchema`: 24 hex characters.
  - `RoleSchema`: the 5 roles.
  - `type Role`.
- Produces (api):
  ```ts
  export interface Config { port: number; mongoUri: string; jwtSecret: string; codeSecret: string; brevoKey: string | null; mailFromEmail: string | null; mailFromName: string; demoMode: boolean; packsDir: string; corsOrigins: string[] }
  loadConfig(env: Record<string, string | undefined>): Config   // throws Error('missing_setting: JWT_SECRET') etc.
  export class ApiError extends Error { status: number; code: string; extra?: Record<string, unknown> }
  fail(status: number, code: string, extra?): never
  errorHandler: express.ErrorRequestHandler   // ZodError → 400 validation_failed + issues; SyntaxError body → 400 invalid_json; ApiError → its status; else 500 internal
  export type Rule = 'public' | Role[]
  export interface Ctx<B = unknown> { req: Request; res: Response; body: B; params: Record<string, string>; account: AccountDoc | null; deps: AppDeps }
  export interface RouteDef<B = unknown> { method: 'get' | 'post' | 'patch' | 'delete'; path: string; rule: Rule; body?: ZodType<B>; status?: number; handler: (ctx: Ctx<B>) => unknown | Promise<unknown> }
  export class Registry { add(def: RouteDef): void; list(): { method: string; path: string; rule: Rule }[]; mount(app: Express, deps: AppDeps): void }
  assertAllRuled(app: Express, registry: Registry): void   // throws Error('unruled_route: GET /x')
  export interface Mailer { send(to: string, subject: string, text: string): Promise<void> }
  brevoMailer(config) | consoleMailer() | memoryMailer(): Mailer & { sent: { to; subject; text }[] }
  export interface AppDeps { config: Config; mailer: Mailer; now: () => Date; realtime?: Realtime }
  createApp(deps: AppDeps): { app: Express; registry: Registry }
  connectDb(uri: string): Promise<void>; disconnectDb(): Promise<void>
  // test helpers
  useTestDb(): void          // beforeAll start MongoMemoryServer + connect; beforeEach clear all collections; afterAll stop
  testDeps(over?): AppDeps   // memoryMailer, fixed secrets of 32+ chars, demoMode false
  ```
  - The rule check (filling `ctx.account` and the 401/403 decisions) is written as a stub here that allows only `public`. Task 5 fills it in.

- [ ] **Step 1: Write the tests.**
  - `common.test.ts`:
    - `PhoneSchema.parse('09171234567') === '+639171234567'`
    - `'+639171234567'` passes through
    - `'0917123'` throws
    - `LngLatSchema` rejects `[NaN, 13]` and `[200, 13]`
    - `EmailSchema.parse(' Ana@Mail.com ') === 'ana@mail.com'`
  - `config.test.ts`:
    - A missing `JWT_SECRET` throws `missing_setting: JWT_SECRET`.
    - A `JWT_SECRET` under 32 characters throws `weak_setting: JWT_SECRET`.
    - `PORT: ''` gives 4000.
  - `rules.test.ts`:
    - `an unruled route stops startup`: `app.get('/v1/raw', …)` added outside the registry makes `assertAllRuled` throw `unruled_route: GET /v1/raw`.
    - `a def without a rule is refused`: `registry.add({ … rule: undefined })` throws `unruled_route`.
    - `body is validated`: a `post` route with `body: z.object({ n: z.number() })` answers 400 with `error: 'validation_failed'` to `{ n: 'x' }`.
    - `bad JSON gives invalid_json`.
    - `thrown errors become 500 internal without a stack`.
  - `health.test.ts` uses `createApp(testDeps())`.
- [ ] **Step 2: Run** `pnpm --filter @todago/contracts test; pnpm --filter @todago/api test`. Expected: FAIL (the modules are missing).
- [ ] **Step 3: Implement the files listed above.**
  - Install `zod@4.6.7` in contracts.
  - Install `mongoose@9.13.4`, `zod@4.6.7`, `jose@6.3.1`, `express-rate-limit@8.7.6`, `socket.io@4.8.4` and `@todago/contracts` in api, plus the dev dependencies `mongodb-memory-server@12.0.0` and `socket.io-client@4.8.4`.
  - Set `testTimeout: 30000` and `hookTimeout: 120000` in the api vitest config (the first MongoDB download is slow).
  - `assertAllRuled` walks `app.router.stack` (Express 5) and compares each `layer.route` (path and methods) with `registry.list()`.
  - `.env.example` adds `JWT_SECRET`, `CODE_SECRET`, `DEMO_MODE`, `PACKS_DIR` and `CORS_ORIGINS`, each with a comment.
- [ ] **Step 4: Run** `pnpm -r test && pnpm -r typecheck`. Expected: all pass.
- [ ] **Step 5: Commit:** `feat(api): contracts, config, rule registry, error shape, test harness`.

### Task 4: Security building blocks

**Files:**
- Create: `apps/api/src/lib/password.ts`, `tokens.ts`, `totp.ts`, `codes.ts`, `phone.ts`
- Test: `apps/api/test/lib/security.test.ts`

**Interfaces:**
- Produces:
  ```ts
  hashPassword(pw: string): Promise<string>; verifyPassword(pw: string, stored: string): Promise<boolean>   // scrypt$salt$hash; false for malformed stored
  signAccess(cfg, accountId: string, roles: Role[], now: Date): Promise<string>   // 15 min
  verifyAccess(cfg, token: string, now: Date): Promise<{ sub: string; roles: Role[] } | null>
  signMfa(cfg, accountId, now): Promise<string>; verifyMfa(cfg, token, now): Promise<string | null>   // purpose 'mfa', 5 min
  newOpaqueToken(): string   // 32 random bytes base64url
  sha256(s: string): string
  totpCode(secretBase32: string, at: Date): string; verifyTotp(secretBase32: string, code: string, at: Date): boolean   // ±1 step
  newTotpSecret(): string    // base32 of 20 random bytes
  otpauthUrl(secret: string, email: string): string   // otpauth://totp/TODA-GO:<email>?secret=…&issuer=TODA-GO
  newEmailCode(): string     // 6 digits via crypto.randomInt(0, 1_000_000), zero-padded
  hashEmailCode(cfg, purpose: CodePurpose, accountId: string, code: string): string   // HMAC-SHA256 hex
  ```
- [ ] **Step 1: Write the tests.**
  - The password round trip is true. A wrong password and the malformed `'abc'` are false.
  - `verifyAccess` returns null after 15 minutes (pass a `now` 16 minutes later) and null for a token signed with a different secret.
  - The mfa token is not accepted by `verifyAccess` (its purpose differs).
  - TOTP passes the RFC 6238 SHA-1 vectors: secret `GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ` (ASCII `12345678901234567890`) gives `287082` at 59 s, `081804` at 1111111109 s and `050471` at 1111111111 s (the last 6 digits).
  - `verifyTotp` accepts the previous and next step and rejects 2 steps away.
  - `newEmailCode` matches `/^\d{6}$/` across 200 draws.
  - `hashEmailCode` differs by purpose.
- [ ] **Step 2: Run** `pnpm --filter @todago/api test security`. Expected: FAIL.
- [ ] **Step 3: Implement** with `node:crypto` (`scrypt`, `timingSafeEqual`, `createHmac`, `randomBytes`, `randomInt`) and `jose` (`SignJWT`, `jwtVerify` with `currentDate: now`). Use an RFC 4648 base32 decoder for TOTP.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat(api): password hashing, tokens, TOTP and email code primitives`.

### Task 5: Auth — register, login, refresh, logout, email codes, reset, and the rule check

**Files:**
- Create: `apps/api/src/modules/accounts/account.model.ts`, `profiles.model.ts`
- Create: `apps/api/src/modules/auth/{auth.routes.ts,auth.service.ts,refresh.model.ts,code.model.ts}`
- Create: `packages/contracts/src/auth.ts`
- Modify: `apps/api/src/lib/rules.ts` (the real rule check), `apps/api/src/app.ts`
- Test: `apps/api/test/auth/auth.test.ts`, `test/auth/rules-check.test.ts`

**Interfaces:**
- Produces (contracts):
  - `RegisterBody`: `{ email, password, role: 'passenger' | 'driver', name, phone }`, plus for drivers `licenseNo`, `plate`, `trikeColor`, `capacity: 4 | 6`.
  - `LoginBody`, `RefreshBody { refreshToken }`, `CodeBody { email, code }`, `EmailBody { email }`, `ResetBody { resetToken, password }`.
  - `TokensOut { accessToken, refreshToken, account: AccountOut }`.
  - `AccountOut { id, email, roles, status, emailVerified }`.
- Produces (api):
  - `Account` model with `toAccountOut(doc)`. `PassengerProfile` and `DriverProfile` models as in spec section 12.
  - `revokeAll(accountId)`.
  - The rule check reads `Authorization: Bearer <token>` and loads the account. A `superAdmin` passes `admin` rules and a `president` passes `driver` rules.
  - Routes, all under `/v1/auth`:
    - `POST register` (201, sends a verify code)
    - `POST login`
    - `POST refresh`
    - `POST logout`
    - `POST verify-email`
    - `POST resend-code`
    - `POST forgot-password`
    - `POST verify-reset-code` (returns `{ resetToken }`)
    - `POST reset-password`
  - `demoCode` is added to code-sending responses when `config.demoMode`.
  - The login rate limit is 10 per 15 minutes, keyed on IP and email. The code-send limit is 20 per hour per IP. Both are skipped when `deps.config` has `rateLimit: false` (test option).
  - `email_unverified` is returned by the rule check for passenger and driver rules when `!emailVerified`. `/v1/me` and the auth routes do not require verification.
- [ ] **Step 1: Write the tests.** One `it` each:
  - `registers a passenger and emails a 6-digit code`
  - `duplicate email gives 409 email_taken`
  - `email is matched case- and space-insensitively`
  - `login with wrong password gives 401 bad_credentials` (the same answer for an unknown email)
  - `verify-email with the mailed code sets emailVerified`
  - `wrong code 5 times then too_many_tries`
  - `expired code gives code_expired` (use `deps.now` set 11 minutes ahead)
  - `resend within 60 s gives resend_too_soon`
  - `refresh rotates`: the old token gives `refresh_reused` afterwards
  - `reusing a refresh token revokes its family`: the new token also fails
  - `logout revokes`
  - `forgot-password answers 200 for an unknown email`
  - `reset flow changes the password and revokes old refresh tokens`
  - `reset token is single-use`
  - `demo mode returns demoCode`
  - `rules-check.test.ts`: on a test-only registry, `no token → 401 unauthenticated`, `wrong role → 403 forbidden`, `superAdmin passes admin rule`, `president passes driver rule`, `unverified passenger gets email_unverified`, `suspension that ended counts as active`
- [ ] **Step 2: Run** `pnpm --filter @todago/api test auth`. Expected: FAIL.
- [ ] **Step 3: Implement per spec section 12.**
  - Code documents: `{ accountId, purpose, hash, tries, expiresAt, sentAt }`, with a TTL index on `expiresAt`.
  - Refresh documents: `{ accountId, hash, familyId, usedAt, revokedAt, expiresAt }`, with a TTL index.
  - The reset token is stored on the code collection with purpose `reset_token`.
  - Login checks the password before the status, then refuses banned and suspended accounts with their codes.
  - Admin roles get the MFA response in Task 6; until then, `admin` login returns `fail(501,'mfa_pending')` (replaced in Task 6).
- [ ] **Step 4: Run** `pnpm --filter @todago/api test && pnpm -r typecheck`. Expected: all pass.
- [ ] **Step 5: Commit:** `feat(api): accounts, login, refresh rotation, email codes, password reset, rule check`.

### Task 6: Admin two-step login and admin accounts

**Files:**
- Create: `apps/api/src/modules/auth/mfa.routes.ts`, `apps/api/src/modules/accounts/admins.routes.ts`, `apps/api/scripts/create-superadmin.ts`
- Test: `apps/api/test/auth/mfa.test.ts`

**Interfaces:**
- Produces:
  - `POST /v1/auth/mfa { mfaToken, code }` returns `TokensOut`.
  - An admin login returns `{ mfa: 'setup', mfaToken, secret, otpauthUrl }` or `{ mfa: 'verify', mfaToken }`.
  - `POST /v1/admin/admins { email, password, name }` (rule `['superAdmin']`) creates an admin account with `emailVerified: true`.
  - `createSuperAdmin(email, password): Promise<void>`.
  - The script runs it with `MONGODB_URI` from the environment; package script `create:superadmin`.
- [ ] **Step 1: Write the tests.**
  - `admin login asks for setup, then a valid TOTP enrols and returns tokens`
  - `second login asks verify`
  - `wrong code gives 401 mfa_invalid`
  - `expired mfaToken (6 min later) gives mfa_invalid`
  - `an access token is not accepted as mfaToken`
  - `only superAdmin creates admins`: an admin gets 403
  - `createSuperAdmin twice for the same email gives email_taken`
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** The setup secret is held inside the setup `mfaToken`'s claims (`secret`), and saved only after a valid code. Remove the 501 placeholder.
- [ ] **Step 4: Run** `pnpm --filter @todago/api test`. Expected: all pass.
- [ ] **Step 5: Commit:** `feat(api): admin TOTP two-step login, admin creation, superadmin script`.

### Task 7: Profiles, discounts, driver verification, account status, audit log

**Files:**
- Create: `apps/api/src/modules/accounts/{me.routes.ts,me.service.ts,review.routes.ts}`, `apps/api/src/lib/audit.ts` (with an `AuditLog` model)
- Create: `packages/contracts/src/me.ts`
- Test: `apps/api/test/accounts/me.test.ts`, `test/accounts/review.test.ts`

**Interfaces:**
- Produces:
  - `GET /v1/me` → `MeOut { account: AccountOut, passenger?: PassengerOut, driver?: DriverOut }`.
  - `PATCH /v1/me` (rule: all roles).
  - `POST /v1/me/discount { kind, validUntil }` (passenger).
  - `GET /v1/admin/reviews?type=drivers|discounts` (admin): the pending list.
  - `POST /v1/admin/drivers/:accountId/verification { decision: 'approved' | 'rejected', note? }`.
  - `POST /v1/admin/discounts/:accountId { decision }`.
  - `POST /v1/admin/accounts/:accountId/status { status, until?, reason }`.
  - `GET /v1/admin/audit?limit=50`.
  - `audit(actorId, action, targetType, targetId, details)`.
  - `deps.realtime?.disconnectAccount(id)` is called on a ban or suspension.
- [ ] **Step 1: Write the tests.**
  - `me returns account and passenger profile`
  - `me patch ignores protected fields`: the body includes `roles: ['admin']`, `status`, `isPresident: true` and `verification`, and none of them changes
  - `discount request becomes pending, admin approves, audit row written`
  - `discount with validUntil in the past is validation_failed`
  - `driver verification approve writes reviewedBy`
  - `ban applies to an existing access token`: the token issued before the ban gets 403 `account_banned`, and refresh fails
  - `suspend requires until in the future and a reason`
  - `non-admin gets 403 on review routes`
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** The PATCH body schema is strict about which keys it applies (`pick` the allowed fields). Unknown keys are dropped, not rejected, so older apps keep working.
- [ ] **Step 4: Run.** Expected: all pass.
- [ ] **Step 5: Commit:** `feat(api): profiles, discount and driver reviews, account status, audit log`.

### Task 8: TODAs, lines, presidents, invites, TODA pack

**Files:**
- Create: `apps/api/src/modules/todas/{toda.model.ts,todas.routes.ts,todas.service.ts,invite.model.ts}`, `apps/api/src/lib/meta.ts` (a `Meta` counter model: `bump(key)`, `get(key)`)
- Create: `packages/contracts/src/todas.ts`
- Test: `apps/api/test/todas/todas.test.ts`

**Interfaces:**
- Produces:
  - Public: `GET /v1/todas`, `GET /v1/todas/:id` (with lines), `GET /v1/todas/pack` → `{ version: number, todas: TodaLine[], fares: FareConfig }` in core shape. `lines` puts the main line first; `stops` is all stop points; `radiusMeters` is `zoneRadiusM`.
  - Admin:
    - `POST /v1/admin/todas`
    - `PATCH /v1/admin/todas/:id`
    - `POST /v1/admin/todas/:id/lines`
    - `PATCH /v1/admin/lines/:lineId`
    - `DELETE /v1/admin/lines/:lineId`
    - `POST /v1/admin/todas/:id/president { driverAccountId }`
  - President: `POST /v1/todas/:id/invites { driverAccountId }` (rule `['president','admin']`; a president may invite only for their own TODA).
  - Driver: `GET /v1/me/invites`, `POST /v1/me/invites/:inviteId/accept`.
  - The TODA pack version is `meta 'todaPack'`, bumped on every TODA or line write.
- [ ] **Step 1: Write the tests.**
  - `admin creates a toda and a line; pack version goes up by 2`
  - `line with one point is validation_failed`
  - `toda pack has core TodaLine shape and matchToda finds it`: this calls core `matchToda` with a pickup at the terminal and a destination on the line
  - `president of another toda cannot invite (403 forbidden)`
  - `invite accepted sets driver todaId; second accept gives conflict`
  - `inviting a driver who already has a toda gives already_member`
  - `appointing a non-member as president gives conflict`
  - `passenger cannot create todas`
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `terminal` is `{ type: 'Point', coordinates }` with a 2dsphere index. `path` is a LineString.
  - Appointing a president sets `isPresident` on the driver profile and adds `president` to the account's roles. The previous president of that TODA loses both.
  - Each admin write calls `audit`.
- [ ] **Step 4: Run.** Expected: all pass.
- [ ] **Step 5: Commit:** `feat(api): TODAs, lines, presidents, invites and the offline TODA pack`.

### Task 9: Versioned fares, sync check, pack hosting

**Files:**
- Create: `apps/api/src/modules/fares/{fare.model.ts,fares.routes.ts}`, `apps/api/src/modules/sync/sync.routes.ts`
- Create: `packages/contracts/src/fares.ts`, `packages/contracts/src/sync.ts`
- Test: `apps/api/test/fares/fares.test.ts`, `test/sync/sync.test.ts`

**Interfaces:**
- Produces:
  - `currentFares(): Promise<{ version: number; config: FareConfig }>`: seeds version 1 from `DEFAULT_FARE_CONFIG` when the collection is empty. It is safe to call twice at the same time (unique index on `version`; a duplicate key error is retried by reading).
  - `GET /v1/fares/current` (public).
  - `GET /v1/admin/fares` (all versions, newest first).
  - `POST /v1/admin/fares` (body: `FareConfigSchema`) → version + 1.
  - `GET /v1/sync` → `{ townPack: { town, version, manifestSha256 }, todaPack: { version }, fares: { version } }`. `manifestSha256` is the SHA-256 of `PACKS_DIR/lucena/manifest.json`, read once at startup.
  - `/packs` is served with `express.static(config.packsDir)`. `manifest.json` gets `Cache-Control: no-cache`; other files get `public, max-age=86400, immutable`.
  - The static mount is registered in the registry as a `public` rule entry, `{ method: 'get', path: '/packs/*' }`, so `assertAllRuled` sees it.
- [ ] **Step 1: Write the tests.**
  - `first read seeds version 1 equal to DEFAULT_FARE_CONFIG`
  - `admin posts a new version; old one kept`
  - `discount percent 120 is validation_failed`
  - `negative baseFare is validation_failed`
  - `sync reports versions and changes after a fare post`
  - `pack manifest served with no-cache and roads.bin bytes match the file`
  - `GET /packs/lucena/../../package.json is 404`
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** `FareConfigSchema` lives in contracts and follows core's `FareConfig` type, using `satisfies z.ZodType<FareConfig>`.
- [ ] **Step 4: Run.** Expected: all pass.
- [ ] **Step 5: Commit:** `feat(api): versioned fares, sync check and town pack hosting`.

### Task 10: Live connection with login check, and server wiring

**Files:**
- Create: `apps/api/src/realtime/socket.ts`
- Modify: `apps/api/src/server.ts`
- Test: `apps/api/test/realtime/socket.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface Realtime { emitToAccount(id: string, event: string, data: unknown): void; emitToRole(role: Role, event: string, data: unknown): void; disconnectAccount(id: string): void; close(): Promise<void> }
  attachRealtime(server: http.Server, deps: AppDeps): Realtime
  ```
  - `server.ts`: `loadConfig(process.env)`, then `connectDb`, `createApp`, `http.createServer` and `attachRealtime`, then sets `deps.realtime`, runs `assertAllRuled` and listens. The mailer is Brevo when a key is set, otherwise the console.
- [ ] **Step 1: Write the tests.** A real HTTP server on port 0 with `socket.io-client`:
  - `no token is refused with unauthenticated`
  - `valid token connects and receives emitToAccount`
  - `role room receives emitToRole('driver')`
  - `banned account is refused`
  - `banning disconnects the socket`: connect, ban via the admin route, then expect a `disconnect` event within 2 s
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** with a Socket.IO `io.use` middleware: `verifyAccess`, then load the account, check its status, and attach the id and roles. Rooms are `account:<id>` and `role:<r>`.
- [ ] **Step 4: Run** `pnpm --filter @todago/api test`. Expected: all pass. Then `node --check`-style start: `MONGODB_URI=<memory uri> node src/server.ts` is skipped, because the server start is covered by `test/server.test.ts`. That test calls an exported `start(deps, port)`, checks `/health` and closes it.
- [ ] **Step 5: Commit:** `feat(api): authenticated Socket.IO with account and role rooms`.

### Task 11: Every route as every role

**Files:**
- Test: `apps/api/test/roles-matrix.test.ts`

**Interfaces:**
- Consumes: `registry.list()` (Task 3), `loginAs(role)` (add it to `test/helpers/app.ts`: it creates a verified account of that role — a president gets a TODA and the flag — and returns an access token. An admin's token is signed directly, skipping MFA).

- [ ] **Step 1: Write the test.**
  - For every entry in `registry.list()` except `/packs/*`, and for each caller in `[none, passenger, driver, president, admin, superAdmin]`, send the request with `:params` filled with a valid unused ObjectId and an empty JSON body.
  - Expect: when the rule admits the caller, the status is not 401 and not 403. Otherwise it is 401 for none and 403 for the others.
  - Admission: `public` admits all; `superAdmin` admits whatever `admin` admits; `president` admits whatever `driver` admits.
  - One generated `it` per route and caller, so a failure names both.
- [ ] **Step 2: Run** `pnpm --filter @todago/api test roles-matrix`. Expected: PASS if Tasks 5–10 are right. A FAIL names the route and caller to fix (fix the route, not the test).
- [ ] **Step 3: Run the whole repo:** `pnpm -r typecheck && pnpm -r test && pnpm -r build`. Expected: exit 0.
- [ ] **Step 4: Commit:** `test(api): every route checked as every role`.
