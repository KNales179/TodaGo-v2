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
pnpm packs:serve # optional: serve your local, unpushed town pack on port 4100
pnpm pack:map    # rebuild the map page and add it, with the fonts, to packs/lucena
```

### Testing the phone app locally

1. `cd apps/mobile`, then `npx expo start --clear`. Always start Expo from `apps/mobile`, never from the repo root.
2. Scan the QR code with Expo Go (phone and computer on the same Wi-Fi), or press `w` for the browser.

The first open needs the internet: the app downloads Lucena (about 5 MB: the map, fonts, places, roads and fares) and
then works offline. The download comes from this repo on GitHub (`packs/lucena`, served by raw.githubusercontent.com),
so every install (the APK, Expo Go, the browser) gets it with nothing else running. To try a town pack you haven't
pushed yet, run `pnpm packs:serve` and start Expo with `EXPO_PUBLIC_PACK_URL=http://<your computer's IP>:4100`.
The API defaults to port 4000 on the computer running Expo; set `EXPO_PUBLIC_API_URL` to point elsewhere.

### Updates

The app checks for three kinds of update each time it opens, and stays quiet when offline:

| What changed | How to publish it | What the phone does |
| --- | --- | --- |
| The town pack (`packs/lucena`) | commit and push | downloads it quietly; it shows on the next open |
| App code, text, screens, pictures | `cd apps/mobile`, then `eas update --channel preview --message "what changed"` | downloads it and asks **Restart now / Later** (Later starts it on the next open) |
| Native parts (a new native library or permission) | raise `"version"` in `apps/mobile/app.json`, run `eas build -p android --profile preview`, put the new version and the APK link in `release/android.json`, commit and push | shows **TODA-GO x.y.z is out** with a **Download** button |

Code updates reach only APKs with the same `"version"` (the runtime version follows it), so an update that needs new
native code never lands on an APK that can't run it. Code updates don't apply in Expo Go or the browser.

The map is Sakto's: MapLibre GL JS drawing the pack's `map.pmtiles` inside a WebView (an iframe in the browser), with
a **3D** button that tilts it. TODAs and fares from the server are saved on the phone, so they still show offline.

## Demo mode

There are two ways to try TODA-GO.

### On the phone, with no server

Open the app (after its one-time download) and tap **Try the demo**, as a passenger or as a driver. The welcome screen offers it, and so does the intro while the server wakes up. Everything runs on the phone:
- a pretend server with a simulated driver or simulated passengers;
- the Lucena town pack, downloaded on the first open.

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

