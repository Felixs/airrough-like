# <img src="public/favicon.svg" width="40" height="40" alt="" align="top"> Airport Auto Battler

A browser roguelite where you build and grow an airport through Days of traffic until you miss a Daily Quota.

**▶ Play it in the browser: https://felixs.github.io/airrough-like/**

Or run it yourself with Docker (images for Intel/AMD `linux/amd64` and ARM `linux/arm64`, e.g. a Raspberry Pi):

```bash
docker run -d -p 8080:80 --name airport-auto-battler ghcr.io/felixs/airrough-like:latest
```

Then open http://localhost:8080. Versions and their images are listed under [Releases](https://github.com/Felixs/airrough-like/releases).

## Screenshots

| | |
|---|---|
| ![Live Day: flight strips, the airfield, Emergency Actions and the Quota bar](docs/screenshots/live-day.png) | ![Plan Mode: Forecast, Run Calendar and upgrades](docs/screenshots/plan-mode.png) |
| **Live Day**: the ATC Tower handles the traffic; you watch the Quota, fuel and Alerts, and click a strip or alert to ring its aircraft | **Plan Mode**: Money Warnings, Forecast, a clickable Run Calendar with Day details, grouped upgrades |
| ![Build Mode: drawing Taxiways and placing Stands on the tile grid](docs/screenshots/build-mode.png) | ![The end-of-Day report](docs/screenshots/day-report.png) |
| **Build Mode**: pick Stands, Runways and buildings from priced tiles; draw Taxiways, buy Land | **Day report**: money, traffic and safety at a glance, and where the Day went: the Bottlenecks, each with a fix |
| ![Main Menu](docs/screenshots/main-menu.png) | ![Unlockables and Boosts](docs/screenshots/unlockables-boosts.png) |
| **Main Menu** | **Unlockables & Boosts** bought with Air Miles |
| ![Live Day at dawn: aircraft lights over the dark airfield](docs/screenshots/live-day-dawn.png) | ![Leaving Build Mode with unconfirmed changes](docs/screenshots/build-confirm.png) |
| **Dawn**: the day–night cycle, with navigation, beacon and landing lights on the aircraft | **Build or discard**: leaving Build Mode or starting the Day with unconfirmed changes asks first |
| ![Picking an Airline Contract after a won Week](docs/screenshots/contract-offer.png) | ![Plan Mode in the light look](docs/screenshots/plan-light.png) |
| **Airline Contracts**: after a won Week, pick one of three (or skip for money); each steers the traffic for the rest of the Run | **Light look**: Options → Look switches the menus and panels to a pale "tower by day" console |
| ![A phone: the Live Day with the map on top and the flight strips below](docs/screenshots/phone-live-day.png) | ![A phone: Plan Mode in one column](docs/screenshots/phone-plan-mode.png) |
| **On a phone** the Live Day stacks: the 3D map on top, flight strips and the Tower panel below | **Plan Mode on a phone**: one column |
| ![Replaying the worst Bottleneck of the Day from the Day report](docs/screenshots/replay.png) | |
| **Replay**: the Day report's "Where the Day went" lists what held the airport back; ▶ Watch plays its worst stretch again | |

### The look

Day 1 at the best quality (`?quality=high`), from the starting view at five times of day and closer up. The last
pictures show buildings a Day 1 airport lacks: the script draws a built-up test layout in place of the Run's
(`?debug` → `aab.showLayout(structures)`, only the picture changes).

| | |
|---|---|
| ![Dawn](docs/screenshots/look/1-dawn.jpg) | ![Morning](docs/screenshots/look/2-morning.jpg) |
| **05:45** dawn: runway and aircraft lights | **08:30** morning |
| ![Midday](docs/screenshots/look/3-midday.jpg) | ![Evening](docs/screenshots/look/4-evening.jpg) |
| **12:30** midday | **19:15** low evening sun |
| ![Night](docs/screenshots/look/5-night.jpg) | ![Straight down over the airport](docs/screenshots/look/overhead.jpg) |
| **21:15** night: lit windows and floodlit aprons | Straight down over the airport |
| ![A parked aircraft with its ground vehicles](docs/screenshots/look/parked-morning.jpg) | ![The Terminal and its jet bridges](docs/screenshots/look/terminal-midday.jpg) |
| A parked aircraft and its ground vehicles | The Terminal and its jet bridges |
| ![A taxiing aircraft](docs/screenshots/look/taxiing-midday.jpg) | ![A parked aircraft in the evening sun](docs/screenshots/look/parked-evening.jpg) |
| A taxiing aircraft | The same Stand in the evening sun |
| ![A parked aircraft at night](docs/screenshots/look/parked-night.jpg) | ![The Terminal at night](docs/screenshots/look/terminal-night.jpg) |
| A parked aircraft at night | The Terminal at night |
| ![The Terminal and the Cargo Hub grown by two wings each](docs/screenshots/look/wings-day.jpg) | ![The wings at night](docs/screenshots/look/wings-night.jpg) |
| The Terminal and the Cargo Hub, each grown by two wings | The same at night |
| ![Every Support Building](docs/screenshots/look/support-day.jpg) | ![Every Support Building at night](docs/screenshots/look/support-night.jpg) |
| Every Support Building: Ramp Agent Station, Admin and Airline Offices, Fire & Rescue, Fuel Farm, De-icing Pad | The same at night |
| ![A Terminal facing north](docs/screenshots/look/facing-north.jpg) | ![A Cargo Hub facing east](docs/screenshots/look/facing-east.jpg) |
| A Terminal facing north, onto Stands on its north side | A Cargo Hub facing east |
| ![Support Buildings facing west](docs/screenshots/look/facing-west.jpg) | |
| Support Buildings facing west onto a Taxiway | |

The screenshots are taken automatically from the real game by the [Screenshots workflow](.github/workflows/screenshots.yml) whenever the UI changes (`scripts/screenshots.mjs`); run with the input `shots: buildings` it takes only the building
pictures, a quick check after changing the buildings.

- Domain language: [`CONTEXT.md`](CONTEXT.md)
- Decisions: [`docs/adr/`](docs/adr). Babylon.js draws the airport in 3D; all game logic lives in a pure TypeScript simulation.
- Design notes and prototype findings: [`docs/`](docs)
- Work is tracked as GitHub issues labelled `ready-for-agent`

## Develop

```bash
npm install
npm run dev        # local dev server
npm test           # simulation tests (Vitest)
npm run typecheck
npm run build      # production build into dist/
```

## Layout

- `src/sim/`: the simulation. No rendering or DOM imports; fixed 15-second steps; unit-tested.
- `src/render/`: the Babylon.js 3D view (airfield, aircraft models, camera, lighting) that draws the simulation's state.
- `src/ui/`: DOM panels (top bar etc.).

## Deploy and release

- Every push to `main` runs CI (typecheck, tests, build), publishes the game to GitHub Pages and, when configured, pushes a `latest` image to the GitLab registry for the Raspberry Pi ([`docs/deploy-raspberry-pi.md`](docs/deploy-raspberry-pi.md)).
- **Releases:** bump `version` in `package.json`, merge, then run **Actions → Release → Run workflow** on `main` (or push a tag `v0.2.0`). The [Release workflow](.github/workflows/release.yml) builds `linux/amd64` + `linux/arm64` images, pushes them to `ghcr.io/felixs/airrough-like` (`0.2.0`, `0.2`, `latest`) and creates a GitHub Release linking them and the browser version.
