# Screenshots

Every screen of the game, taken automatically from the real game. The [README](../README.md) shows only the four main
views.

| | |
|---|---|
| ![Live Day: flight strips, the airfield, Emergency Actions and the Quota bar](screenshots/live-day.png) | ![Plan Mode: Forecast, Run Calendar and upgrades](screenshots/plan-mode.png) |
| **Live Day**: the ATC Tower handles the traffic; you watch the Quota, fuel and Alerts, and click a strip or alert to ring its aircraft | **Plan Mode**: Money Warnings, Forecast, a clickable Run Calendar with Day details, grouped upgrades |
| ![Build Mode: drawing Taxiways and placing Stands on the tile grid](screenshots/build-mode.png) | ![The end-of-Day report](screenshots/day-report.png) |
| **Build Mode**: pick Stands, Runways and buildings from priced tiles; draw Taxiways, buy Land | **Day report**: money, traffic and safety at a glance, and where the Day went: the Bottlenecks, each with a fix |
| ![Main Menu](screenshots/main-menu.png) | ![Unlockables and Boosts](screenshots/unlockables-boosts.png) |
| **Main Menu** | **Unlockables & Boosts** bought with Air Miles |
| ![Live Day at dawn: aircraft lights over the dark airfield](screenshots/live-day-dawn.png) | ![Leaving Build Mode with unconfirmed changes](screenshots/build-confirm.png) |
| **Dawn**: the day–night cycle, with navigation, beacon and landing lights on the aircraft | **Build or discard**: leaving Build Mode or starting the Day with unconfirmed changes asks first |
| ![Picking an Airline Contract after a won Week](screenshots/contract-offer.png) | ![Plan Mode in the light look](screenshots/plan-light.png) |
| **Airline Contracts**: after a won Week, pick one of three (or skip for money); each steers the traffic for the rest of the Run | **Light look**: Options → Look switches the menus and panels to a pale "tower by day" console |
| ![A phone: the Live Day with the map on top and the flight strips below](screenshots/phone-live-day.png) | ![A phone: Plan Mode in one column](screenshots/phone-plan-mode.png) |
| **On a phone** the Live Day stacks: the 3D map on top, flight strips and the Tower panel below | **Plan Mode on a phone**: one column |
| ![Replaying the worst Bottleneck of the Day from the Day report](screenshots/replay.png) | |
| **Replay**: the Day report's "Where the Day went" lists what held the airport back; ▶ Watch plays its worst stretch again | |

### The look

Day 1 at the best quality (`?quality=high`), from the starting view at five times of day and closer up. The last
pictures show buildings a Day 1 airport lacks: the script draws a built-up test layout in place of the Run's
(`?debug` → `aab.showLayout(structures)`, only the picture changes).

| | |
|---|---|
| ![Dawn](screenshots/look/1-dawn.jpg) | ![Morning](screenshots/look/2-morning.jpg) |
| **05:45** dawn: runway and aircraft lights | **08:30** morning |
| ![Midday](screenshots/look/3-midday.jpg) | ![Evening](screenshots/look/4-evening.jpg) |
| **12:30** midday | **19:15** low evening sun |
| ![Night](screenshots/look/5-night.jpg) | ![Straight down over the airport](screenshots/look/overhead.jpg) |
| **21:15** night: lit windows and floodlit aprons | Straight down over the airport |
| ![A parked aircraft with its ground vehicles](screenshots/look/parked-morning.jpg) | ![The Terminal and its jet bridges](screenshots/look/terminal-midday.jpg) |
| A parked aircraft and its ground vehicles | The Terminal and its jet bridges |
| ![A taxiing aircraft](screenshots/look/taxiing-midday.jpg) | ![A parked aircraft in the evening sun](screenshots/look/parked-evening.jpg) |
| A taxiing aircraft | The same Stand in the evening sun |
| ![A parked aircraft at night](screenshots/look/parked-night.jpg) | ![The Terminal at night](screenshots/look/terminal-night.jpg) |
| A parked aircraft at night | The Terminal at night |
| ![The Terminal and the Cargo Hub grown by two wings each](screenshots/look/wings-day.jpg) | ![The wings at night](screenshots/look/wings-night.jpg) |
| The Terminal and the Cargo Hub, each grown by two wings | The same at night |
| ![Every Support Building](screenshots/look/support-day.jpg) | ![Every Support Building at night](screenshots/look/support-night.jpg) |
| Every Support Building: Ramp Agent Station, Admin and Airline Offices, Fire & Rescue, Fuel Farm, De-icing Pad | The same at night |
| ![A Terminal facing north](screenshots/look/facing-north.jpg) | ![A Cargo Hub facing east](screenshots/look/facing-east.jpg) |
| A Terminal facing north, onto Stands on its north side | A Cargo Hub facing east |
| ![Support Buildings facing west](screenshots/look/facing-west.jpg) | |
| Support Buildings facing west onto a Taxiway | |

The screenshots are taken automatically from the real game by the [Screenshots workflow](../.github/workflows/screenshots.yml) whenever the UI changes (`scripts/screenshots.mjs`); run with the input `shots: buildings` it takes only the building
pictures, a quick check after changing the buildings.

