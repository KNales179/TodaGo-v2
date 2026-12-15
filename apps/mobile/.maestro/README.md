# Maestro flows (spec §14)

These flows drive the app the way a person would. They run on your machine, not in CI. You need:

- **Two Android emulators**, for example `emulator-5554` (the passenger) and `emulator-5556` (the driver).
- **The API in demo mode**, so email codes show on screen: `DEMO_MODE=true pnpm --filter @todago/api dev`.
- **The app** built and installed on both emulators: `npx expo run:android`. Set `EXPO_PUBLIC_API_URL=http://10.0.2.2:4000` when you build.
- **Two demo accounts:**
  - A passenger: `PASSENGER_EMAIL` and `PASSENGER_PASSWORD`.
  - An approved driver who is in a TODA and has a GCash number: `DRIVER_EMAIL` and `DRIVER_PASSWORD`.
  - The demo seed (`pnpm --filter @todago/api seed`) makes both: `passenger.demo@example.com` and `driver.demo@example.com`, password `demo-todago`.
- **[Maestro](https://maestro.mobile.dev)**, installed.

The two **phone demo** flows (stage 6) need none of this: one emulator, the app installed, no API. Location
permission isn't asked for in the phone demo.

## Run

```sh
# One ride, end to end: book on one emulator, accept and drive it on the other.
maestro --device emulator-5554 test -e PASSENGER_EMAIL=p@demo.ph -e PASSENGER_PASSWORD=demo1234 .maestro/passenger-book.yaml &
maestro --device emulator-5556 test -e DRIVER_EMAIL=d@demo.ph -e DRIVER_PASSWORD=demo1234 .maestro/driver-accept-ride.yaml
wait

# One emulator at a time:
maestro test -e EMAIL=new@demo.ph .maestro/signup.yaml
maestro test -e PASSENGER_EMAIL=p@demo.ph -e PASSENGER_PASSWORD=demo1234 .maestro/cancel.yaml

# The phone demo, no server (each takes a few minutes: the simulated trike drives at 10 m/s):
maestro test .maestro/demo-passenger.yaml
maestro test .maestro/demo-driver.yaml
```

The passenger flow waits up to 2 minutes for a driver, so start the driver flow within that time.

## What they cover

| Flow | Steps |
|---|---|
| `signup.yaml` | Sign up as a passenger, read the demo code, verify, land on the map |
| `passenger-book.yaml` | Log in, search Pacific Mall, book a Classic ride in cash, follow it to "You have arrived", rate 5 stars |
| `driver-accept-ride.yaml` | Log in, go online, accept the offer, then Arrived → On board → Dropped off → Payment received |
| `cancel.yaml` | Book, then cancel with a reason |
| `demo-passenger.yaml` | Fresh install, Try the demo as a passenger, skip the tour, book SM City, ride to "You have arrived", rate, leave the demo |
| `demo-driver.yaml` | Fresh install, Try the demo as a driver, skip the tour, go online, accept the first request, Arrived → On board → Dropped off → Payment received, leave the demo |
| `_try-demo.yaml` | Shared: opens the phone demo as `ROLE` from the intro or the welcome screen |
