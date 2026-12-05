<p align="center"><img src="public/favicon.svg" width="120" height="120" alt="The Airport Auto Battler crest"></p>

<h1 align="center">Airport Auto Battler</h1>

<p align="center">A browser roguelite where you build and grow an airport through Days of traffic until you miss a Daily Quota.</p>

<p align="center">
  <a href="https://felixs.github.io/airrough-like/"><img src="https://img.shields.io/badge/%E2%96%B6%20Play%20now-in%20your%20browser-38d0b0?style=for-the-badge&labelColor=0b1210" alt="Play now in your browser" height="48"></a>
</p>

<p align="center"><b><a href="https://felixs.github.io/airrough-like/">felixs.github.io/airrough-like</a></b>: no install, it runs in the browser.</p>

| | |
|---|---|
| ![Live Day: flight strips, the airfield, Emergency Actions and the Quota bar](docs/screenshots/live-day.png) | ![Plan Mode: Forecast, Run Calendar and upgrades](docs/screenshots/plan-mode.png) |
| **Live Day**: the ATC Tower handles the traffic while you watch the Quota, the Holding stack and where aircraft wait | **Plan Mode**: Money Warnings, Forecast, the Run Calendar and upgrades |
| ![Build Mode: drawing Taxiways and placing Stands on the tile grid](docs/screenshots/build-mode.png) | ![The end-of-Day report](docs/screenshots/day-report.png) |
| **Build Mode**: lay out Taxiways, Stands, Runways and buildings, in any order | **Day report**: the Day as a chart and the Bottlenecks to fix, each with a replay |

More: [all screenshots](docs/screenshots.md).

## Run it yourself

With Docker (images for Intel/AMD `linux/amd64` and ARM `linux/arm64`, e.g. a Raspberry Pi):

```bash
docker run -d -p 8080:80 --name airport-auto-battler ghcr.io/felixs/airrough-like:latest
```

Then open http://localhost:8080. Versions and their images are listed under [Releases](https://github.com/Felixs/airrough-like/releases).

## Docs

- Domain language: [`CONTEXT.md`](CONTEXT.md)
- Decisions: [`docs/adr/`](docs/adr). Babylon.js draws the airport in 3D; all game logic lives in a pure TypeScript simulation.
- Design notes and prototype findings: [`docs/`](docs)
- Work is tracked as GitHub issues labelled `ready-for-agent`

## Develop

```bash
npm ci             # install the exact versions in package-lock.json
npm run dev        # local dev server
npm test           # simulation tests (Vitest)
npm run typecheck
npm run lint       # formatting and lint (Biome); npm run format fixes them
npm run build      # production build into dist/
```

## Layout

- `src/sim/`: the simulation. No rendering or DOM imports; fixed 15-second steps; unit-tested.
- `src/render/`: the Babylon.js 3D view (airfield, aircraft models, camera, lighting) that draws the simulation's state.
- `src/ui/`: DOM panels (top bar etc.).

## Deploy and release

- Every push to `main` runs CI (lint, typecheck, tests, build); once it passes, the game is published to GitHub Pages. CI also, when configured, pushes a `latest` image to the GitLab registry for the Raspberry Pi ([`docs/deploy-raspberry-pi.md`](docs/deploy-raspberry-pi.md)).
- **Releases:** bump `version` in `package.json`, merge, then run **Actions → Release → Run workflow** on `main` (or push a tag `v0.2.0`). The [Release workflow](.github/workflows/release.yml) builds `linux/amd64` + `linux/arm64` images, pushes them to `ghcr.io/felixs/airrough-like` (`0.2.0`, `0.2`, `latest`) and creates a GitHub Release linking them and the browser version.
