# TODA-GO

Tricycle ride-hailing for Lucena City's TODAs: a passenger and driver app, an API, and an admin website. This is the rebuild, made to demo, with sample data and guided tours. The original 2025 repos are kept unchanged as a keepsake.

## Folders

| Path | What it is |
|---|---|
| `apps/api` | Express 5 API |
| `apps/admin` | Admin website (Vite + React + Tailwind) |
| `apps/mobile` | Passenger and driver app (Expo + NativeWind) |
| `packages/core` | Shared rules: fares, TODA matching, ride lifecycle, dispatch, offline routing |
| `packages/demo` | The sample world: six TODAs on real Lucena roads, sample people and trips, demo timings, the tour step picker |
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

## Demo mode

There are two ways to try TODA-GO.

### On the phone, with no server

Open the app and tap **Try the demo**, as a passenger or as a driver. The welcome screen offers it, and so does the intro while the server wakes up. Everything runs on the phone:
- a pretend server with a simulated driver or simulated passengers;
- the Lucena town pack, which ships inside the app.

Nothing is saved or sent anywhere. **Leave demo** in the banner, or closing the app, ends it.

### Against the API, with sample data

Set `DEMO_MODE=true` for the API. Seed the database:

```
MONGODB_URI=... pnpm --filter @todago/api seed
```

The seed writes six sample TODAs, about 30 sample people, 110 past rides, reports and appeals.

It refuses to run on a database that has accounts but was never seeded, so a real database is never wiped.

In demo mode the API also:
- resets the demo every night at 03:00 Lucena time;
- sends a bot driver to take any ride left waiting for 20 s.

The login screens list the demo logins, all with the password `demo-todago`:

| Role | Email |
|---|---|
| Passenger | `passenger.demo@example.com` |
| Driver (Sampaguita TODA) | `driver.demo@example.com` |
| TODA president | `president.demo@example.com` |
| Admin (website) | `admin.demo@example.com` |

On the admin site, the demo admin's authenticator code is shown on screen and filled in.

Demo accounts can't be banned, demoted or have their password reset.

### Tours

- **Passenger and driver tours:** start when you first enter the phone demo.
- **Admin tour:** offered after the first sign-in.
- **Run again:** "How TODA-GO works", in the phone's settings or the admin rail, starts a tour again.

After a new town pack is built, copy it into the app with `pnpm --filter @todago/mobile bundle:pack`.
