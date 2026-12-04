---
name: ATC Console
description: "Airport Auto Battler's UI system: a dark air-traffic-control console of monospace panels and signal colours, floating over a realistic 3D airfield."
status: draft
created: 2026-12-04
updated: 2026-12-04
sources:
  - src/style.css
  - docs/prototypes/ui.md
  - docs/game-design.md
  - src/render/airfield.ts
  - src/render/aircraftLayer.ts
  - src/render/buildings.ts
colors:
  # Dark look, "night shift" (default). Values mirror the CSS custom properties in src/style.css :root.
  bg: '#0B1210'
  panel: '#111A17'
  surface: '#15211D'
  hover: '#1C2C27'
  track: '#17221F'
  line: '#22302B'
  text: '#D6E9E3'
  mute: '#8FA8A0'
  teal: '#38D0B0'
  amber: '#F0B54A'
  red: '#FF6B5E'
  green: '#6FD08C'
  pick: '#F0D24A'
  violet: '#B48CFF'
  blue: '#5AA8FF'
  on-accent: '#06231C'
  accent-bg: '#12302A'
  ok-bg: '#12261C'
  ok-line: '#2C5A3C'
  warn-bg: '#2A2214'
  warn-line: '#5A4A2C'
  danger-bg: '#2A1715'
  danger-line: '#5A2C2C'
  pick-bg: '#2A2A16'
  menu-glow: '#12241F'
  # Translucent layers (alpha in the last byte): chip-bg 85%, glass 78%, scrim 72%.
  chip-bg: '#0B1210D9'
  glass: '#111A17C7'
  scrim: '#050A08B8'
  # Light look, "tower by day". Same roles, :root[data-theme='light'].
  bg-light: '#E1E6E3'
  panel-light: '#F1F4F2'
  surface-light: '#E8ECE9'
  hover-light: '#D3DCD8'
  track-light: '#CBD3CF'
  line-light: '#B4BFBA'
  text-light: '#17231F'
  mute-light: '#3C4A44'
  teal-light: '#035447'
  amber-light: '#634000'
  red-light: '#8C1B14'
  green-light: '#165428'
  pick-light: '#8A6D00'
  violet-light: '#5B2A86'
  blue-light: '#1A4F9C'
  on-accent-light: '#FFFFFF'
  accent-bg-light: '#D6EBE4'
  ok-bg-light: '#E0F0E4'
  ok-line-light: '#7FB08D'
  warn-bg-light: '#F5ECDA'
  warn-line-light: '#C9A868'
  danger-bg-light: '#F6E2DF'
  danger-line-light: '#D29790'
  pick-bg-light: '#F4EFCF'
  menu-glow-light: '#F4F7F5'
  chip-bg-light: '#F1F4F2E6'
  glass-light: '#F1F4F2DB'
  scrim-light: '#28322E73'
  # Airfield paint and light (3D scene, same in both looks).
  field-paint-white: '#F2F2EA'
  field-paint-yellow: '#F2C230'
  field-pick-ring: '#F0D24A'
typography:
  console:
    fontFamily: "'JetBrains Mono', ui-monospace, monospace"
    fontWeight: 400
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontWeight: 400
  clock:
    fontFamily: "{typography.console.fontFamily}"
    fontSize: 22px
    fontWeight: 700
  display:
    fontFamily: "{typography.console.fontFamily}"
    fontSize: 22px
    fontWeight: 700
    letterSpacing: 0.04em
  dialog-title:
    fontFamily: "{typography.console.fontFamily}"
    fontSize: 18px
    fontWeight: 700
  label:
    fontFamily: "{typography.console.fontFamily}"
    fontSize: 11px
    fontWeight: 600
    letterSpacing: 0.08em
  button:
    fontFamily: "{typography.console.fontFamily}"
    fontSize: 12px
    fontWeight: 600
  button-large:
    fontFamily: "{typography.console.fontFamily}"
    fontSize: 14px
    fontWeight: 700
  data:
    fontFamily: "{typography.console.fontFamily}"
    fontSize: 12px
    fontWeight: 400
  data-lead:
    fontFamily: "{typography.console.fontFamily}"
    fontSize: 13px
    fontWeight: 400
  small:
    fontFamily: "{typography.console.fontFamily}"
    fontSize: 11px
    fontWeight: 400
  field-lettering:
    fontFamily: "sans-serif"
    fontWeight: 700
    note: "clean sans-serif capitals, open letter spacing"
rounded:
  xs: 2px
  sm: 3px
  DEFAULT: 4px
  md: 5px
  lg: 6px
  xl: 8px
spacing:
  '1': 2px
  '2': 4px
  '3': 6px
  '4': 8px
  '5': 10px
  '6': 12px
  '7': 16px
  '8': 20px
  '9': 24px
  touch-min: 36px
  top-bar: 52px
  plan-head: 56px
  rail: 248px
  rail-collapsed: 52px
  panel: 260px
components:
  top-bar:
    height: "{spacing.top-bar}"
    background: "{colors.glass}"
    borderBottom: "{colors.line}"
    typography: "{typography.console}"
  clock:
    textColor: "{colors.teal}"
    typography: "{typography.clock}"
  panel-section:
    background: "{colors.panel}"
    border: "{colors.line}"
    rounded: "{rounded.lg}"
    padding: "{spacing.5}"
  panel-heading:
    textColor: "{colors.mute}"
    typography: "{typography.label}"
  flight-strip:
    background: "{colors.surface}"
    accentBorder: "{colors.teal}"
    accentBorderHolding: "{colors.amber}"
    accentBorderLowFuel: "{colors.red}"
    backgroundLowFuel: "{colors.danger-bg}"
    rounded: "{rounded.sm}"
    typography: "{typography.small}"
  chip:
    background: "{colors.chip-bg}"
    border: "{colors.line}"
    rounded: "{rounded.DEFAULT}"
    typography: "{typography.label}"
  button-primary:
    background: "{colors.accent-bg}"
    border: "{colors.teal}"
    textColor: "{colors.teal}"
    height: 44px
    rounded: "{rounded.DEFAULT}"
    typography: "{typography.button-large}"
  button-start:
    background: "{colors.teal}"
    textColor: "{colors.on-accent}"
    height: 40px
    rounded: "{rounded.DEFAULT}"
    typography: "{typography.button-large}"
  button-secondary:
    background: transparent
    border: "{colors.line}"
    textColor: "{colors.text}"
    height: "{spacing.touch-min}"
    rounded: "{rounded.DEFAULT}"
    typography: "{typography.button}"
  button-danger:
    background: "{colors.danger-bg}"
    border: "{colors.red}"
    textColor: "{colors.red}"
    height: "{spacing.touch-min}"
    rounded: "{rounded.DEFAULT}"
  toggle-on:
    background: "{colors.accent-bg}"
    border: "{colors.teal}"
    textColor: "{colors.teal}"
  focus-ring:
    outline: "{colors.teal}"
    width: 2px
    offset: 2px
  pick-highlight:
    outline: "{colors.pick}"
    background: "{colors.pick-bg}"
    mapRing: "{colors.field-pick-ring}"
  alert-banner:
    background: "{colors.warn-bg}"
    border: "{colors.amber}"
    backgroundEmergency: "{colors.danger-bg}"
    borderEmergency: "{colors.red}"
    rounded: "{rounded.lg}"
  overlay-card:
    background: "{colors.panel}"
    border: "{colors.line}"
    scrim: "{colors.scrim}"
    rounded: "{rounded.xl}"
    padding: "{spacing.9}"
  quota-bar:
    track: "{colors.track}"
    fillOnPace: "{colors.teal}"
    fillBehind: "{colors.amber}"
    fillMet: "{colors.green}"
    paceMark: "{colors.text}"
  stand-tile:
    freeBorder: "{colors.ok-line}"
    freeText: "{colors.green}"
    reservedBorder: "{colors.warn-line}"
    reservedText: "{colors.amber}"
    busyBorder: "{colors.danger-line}"
    busyText: "{colors.red}"
    busyBackground: "{colors.danger-bg}"
  kpi-tile:
    border: "{colors.line}"
    rounded: "{rounded.lg}"
    labelTypography: "{typography.label}"
  chart-causes:
    movements: "{colors.teal}"
    stands: "{colors.amber}"
    runway: "{colors.blue}"
    closed: "{colors.red}"
    taxiway: "{colors.pick}"
    incident: "{colors.violet}"
---

# ATC Console

## Brand & Style

The game should feel like **working a shift in a control tower**. The UI is the controller's console: dark, quiet panels set in monospace, where colour appears only when something needs attention. The airfield under it is the opposite: realistic 3D with real light, real paint and real aircraft liveries. The console reads like an instrument and the world looks real; keep them apart.

This is Direction B, "ATC Console", which the Player chose on 2026-11-19 out of three prototypes (see the [UI direction record](docs/prototypes/ui.md)). Its signature pieces are the flight strips (Inbound / Holding / Ground), the Emergency Actions panel, Alerts, the Stands overview, the Movements-per-hour bar against the Daily Quota, and the Plan Mode overview. The map has since moved from pixel art, then vector art, to realistic 3D (ADR 0003). The console chrome stayed the same.

There are two looks, picked under Options → Look:
- **Dark, "night shift"** (the default): near-black green panels with teal, amber and red signals.
- **Light, "tower by day"**: pale grey consoles like a daylight ATC display, dark ink and deeper signal colours.

The look changes only the chrome. The 3D airfield keeps its own day and night light.

**Posture:** organic growth. The tokens below are taken from `src/style.css` as built. That file is the implementation, and this document is the contract. Add a token here only when a second screen needs it.

## Colors

Every colour exists in both looks under the same role name: a dark value (`{colors.teal}`) and a light value (`{colors.teal-light}`). In code that is one CSS custom property, `--teal`, which the theme switches. Never hard-code a hex in a component; use the role.

**Ground layers** (back to front):
- `{colors.bg}`: the window behind everything.
- `{colors.panel}`: every panel section, card and dialog.
- `{colors.surface}`: rows inside a panel (strips, alerts).
- `{colors.hover}`: a row under the pointer.
- `{colors.line}`: every 1 px border and divider. Hierarchy comes from borders, not shadows.

**Ink:**
- `{colors.text}`: values and anything the Player acts on.
- `{colors.mute}`: labels, units, times and secondary numbers. Most of the screen is mute, so text-coloured values stand out.

**Signals.** Each colour has one meaning everywhere:

| Role | Means | Used for | Never for |
|---|---|---|---|
| `{colors.teal}` | "yours / active / on track" | clock, selected tab or speed, primary buttons, ready actions, focus ring, Movements bars | warnings |
| `{colors.amber}` | "watch this" | Holding strips, reserved Stands, behind-pace quota, Twists, trade-off catches, Air Miles | errors or decoration |
| `{colors.red}` | "failing / lost money / danger" | low fuel, busy Stands, debt, Boss Days, missed Days, emergency banner, destructive buttons | mere emphasis |
| `{colors.green}` | "fine / done" | free Stands, quota met, ✓ marks, runway-open chip, positive forecasts | the primary action (that's teal) |
| `{colors.pick}` | "the thing you picked" | yellow outline on a picked strip or alert; its 3D twin is the pulsing ring on the map | anything else yellow in the UI |
| `{colors.blue}`, `{colors.violet}` | chart categories only | Runway waiting (blue) and Incidents (violet) in the Day's chart | UI states |

Each signal has a quiet pair for filled backgrounds: `ok-bg`/`ok-line`, `warn-bg`/`warn-line`, `danger-bg`/`danger-line`, `accent-bg` and `pick-bg`. Use the `-bg` colour for fills and the `-line` colour for borders. Put the bright signal colour only on text, the left accent bar or a 1 px border.

**Translucent layers** (wide screens, where the Live Day map fills the window):
- `{colors.glass}`: the top bar, rails and panels over the map, with an 8 px backdrop blur.
- `{colors.chip-bg}`: map chips.
- `{colors.scrim}`: dims the game behind dialogs.

**Contrast**, checked on `{colors.panel}`. The game's rule is that every text colour reaches at least 6:1 in both looks.

| Look | text | mute | teal | amber | red | green | violet | blue |
|---|---|---|---|---|---|---|---|---|
| Dark | 14.0 | 7.0 | 9.1 | 9.6 | 6.3 | 9.4 | 6.9 | 7.2 |
| Light | 14.6 | 8.4 | 8.0 | 8.4 | 8.3 | 8.1 | 8.9 | 7.2 |

The Start button's text on its teal fill is 8.6:1 (dark) and 8.9:1 (light). `{colors.pick-light}` is only 4.4:1, so it may draw outlines and fills but never text.

**Airfield paint** (3D scene, the same in both looks): real airport colours rather than UI colours. Runway markings are `{colors.field-paint-white}`. Taxiway centre lines, stand lead-ins and stop bars are `{colors.field-paint-yellow}`. Hold-short signs are red with white "09-27". Edge lights are blue on taxiways; on runways they are white at the edges and green at thresholds. Airline liveries live in `src/render/aircraftModels.ts`, not here.

## Typography

**One typeface for the console:** `{typography.console}`, JetBrains Mono, loaded at 400 and 700. Every panel, strip, button, dialog and menu uses it. Tabular figures (`font-variant-numeric: tabular-nums`) are on wherever numbers line up: clock, money, quota, KPIs and table cells. Inter (`{typography.body}`) is only the document-level fallback.

| Role | Size / weight | Where |
|---|---|---|
| `clock` | 22 / 700, teal | Live Day clock |
| `display` | 22 / 700, +0.04em | Main Menu title, KPI values, Score banner |
| `dialog-title` | 18 / 700, teal | overlay headings |
| `button-large` | 14 / 700 | Start Day, primary buttons |
| `data-lead` | 13 | dialog lists, leads, the quota label |
| `data` / `button` | 12 (600 on buttons) | most panel content |
| `label` | 11 / 600, uppercase, +0.08em, mute | section headings (`h3`), KPI labels, chips |
| `small` | 11 | strips, alerts, hints, `kbd` |

**11 px is the floor.** Nothing in the UI goes smaller, chart axes and key hints included.

**On the airfield,** building names use `{typography.field-lettering}`: clean sans-serif capitals with open letter spacing, painted on roofs and on the ground. Stand numbers and runway designators keep the console's monospace. Aircraft never carry labels on the map; their details are in the flight strips.

## Layout & Spacing

The spacing steps are 2, 4, 6, 8, 10, 12, 16, 20 and 24 px:
- `{spacing.5}` (10 px) is the gap between Live Day blocks.
- `{spacing.6}` (12 px) is the gap in Plan Mode.
- `{spacing.2}` (4 px) separates rows in a list.

Every clickable control is at least `{spacing.touch-min}` (36 px) tall. Primary buttons are 44 px.

**Live Day:** top bar (52 px), then rail | map | panel, then the Movements-per-hour strip (64 px).
- The rail holds the flight strips. It is 248 px wide and collapses to a 52 px column of counts.
- The Tower panel holds Emergency Actions, Alerts and Stands. It is 260 px wide and collapses to 40 px.
- On wide screens (over 900 px) the 3D map fills the window and everything else floats over it on `{colors.glass}`. The chips sit centred under the top bar.

**Plan Mode:** a 56 px header with tabs, Next Day, money and Start Day. Below it is a three-column grid (`1fr / 1.6fr / 1fr`). Its Build tab uses a 190 px tool palette | map | 280 px side panel (Pending, Checks).

**Breakpoints:**

| Width | What changes |
|---|---|
| ≤ 1200 px | side panels narrow (210 and 220 px); the top bar wraps; Plan Mode drops to 2 columns; Build gets 170 and 240 px sides |
| ≤ 900 px | the map stops filling the window; Live Day stacks (map at 55vh on top, rail and panel below, hour strip hidden); Plan Mode is 1 column with Start Day full width; Build puts tools above the map |
| ≤ 640 px | Day report KPIs and columns stack |

## Elevation & Depth

**The console is flat.** No drop shadows anywhere: depth comes from the layer colours (bg → panel → surface) and 1 px `{colors.line}` borders. Only two things sit "above":
- **Glass** (`{colors.glass}` with an 8 px blur): chrome floating over the 3D map.
- **Overlays** (`{colors.scrim}` behind an `{components.overlay-card}`): dialogs, the Day report, Airline Contract picks and Options.

Stacking order: map 0 → chrome 1–2 → banner 2 → overlays 10 → notices 20 → menu and confirm dialogs 30.

Real depth (sun shadows, glow, haze) belongs to the 3D airfield alone.

## Shapes

Corners are small and get rounder as things get bigger:
- `{rounded.xs}` (2 px): chart bars.
- `{rounded.sm}` (3 px): strips, alerts, stand tiles and `kbd`.
- `{rounded.DEFAULT}` (4 px): every button, chip and tab.
- `{rounded.lg}` (6 px): panels, cards and banners.
- `{rounded.xl}` (8 px): overlay cards and the menu.

Nothing is pill-shaped except the quota track (5 px on a 10 px bar).

**A dashed border means "not quite":** Holding Bays among the Stands, Rush Days on the calendar and locked offers.

## Components

**Flight strip** (`{components.flight-strip}`):
- Shape: a `{colors.surface}` row with a 3 px left accent bar. Columns: callsign | type | size badge | time.
- The accent bar is teal for Inbound and Ground, amber for Holding, and red with a `{colors.danger-bg}` fill for low fuel (the fuel figure turns bold red).
- Hover shows `{colors.hover}`. Picking an aircraft gives its strip the yellow pick outline on `{colors.pick-bg}`.

**Chips** (`{components.chip}`): small status tags on the map (runway state, wind) in label type on `{colors.chip-bg}`. Colour follows the signal table: open is green, blocked or dark is red, changeover is amber, curfew is mute.

**Buttons:**
- `{components.button-primary}`: teal outline on `{colors.accent-bg}`. Use it for "continue" in dialogs.
- `{components.button-start}`: solid teal. Only **one per screen**: Start Day, or the primary in a confirm dialog.
- `{components.button-secondary}`: a line border on transparent, for everything else.
- `{components.button-danger}`: red on `{colors.danger-bg}`, for reset and destructive choices.
- Toggles and tabs that are on use `{components.toggle-on}`.
- Disabled controls drop to 0.5 opacity with a `not-allowed` cursor.
- Buttons name their key in a `kbd` badge.

**Emergency Actions:** a stack of 36 px rows (name, then charges or cost on the right). A row is mute until it can be used ("ready"); then it gets a teal border, text-coloured ink and a teal value.

**Alerts:** compact rows that start with a time (mute), then what happened in capitals (CRASH, MAYDAY …). Warnings are amber. Danger alerts are bold red on `{colors.danger-bg}`.

**Alert banner** (`{components.alert-banner}`): centred over the map for decisions that can't wait (low fuel: Divert / Mayday; Emergency Alert: Intervene). It is amber for a decision and red for an emergency. Its buttons use `currentColor` borders.

**Stand tiles** (`{components.stand-tile}`): a grid of 84 px minimum tiles. The state is always given three ways: border colour, a symbol (○ free, ◐ due with the arriving callsign, ● parked with its callsign) and the words.

**Quota bar** (`{components.quota-bar}`): a 180 × 10 px track. The fill is teal on pace, amber behind and green once met. A 2 px text-coloured pace mark shows where the Player should be by now.

**Movements-per-hour strip:** one column per hour. The forecast bar is in `{colors.line}`, the done bar (narrower, in front) in teal, and the current hour's label is bold teal.

**Overlay card** (`{components.overlay-card}`): 420 px for confirms, 560 px for Options, 640 px for the Day report and 860 px for Contracts. Headings are teal `dialog-title`. Definition lists are label (mute) | value (right-aligned, tabular).

**KPI tile** (`{components.kpi-tile}`): an uppercase mute label, then a 22 px value, then a mute note.

**Day's chart** (`{components.chart-causes}`): Movements are teal bars above the time axis. Waiting is stacked below it by cause: Stands amber, Runway blue, Closed red, Taxiway yellow, Incident violet. Marks: ✖ crash, ⚠ incident, M mayday, ↗ diversion. A legend always sits under the chart.

**Run Calendar day:** a bordered cell.
- Today has a teal border.
- A Boss Day has a red border and red icons.
- A Rush Day has a dashed border.
- A played Day is dimmed to 55% and carries ✓ or ✗.
- A missed Day gets a `{colors.danger-bg}` fill.
- A locked week is dimmed to 35%.

**Offers, Contracts and Unlockables:** teal-outlined cards with an icon column. The benefit is in text colour or teal, and the catch is in amber. Offers the Player can't afford show their price in red. Locked offers have a dashed border.

**Build Mode:** the palette buttons are toggles. Placement ghosts are green when the placement works and red when it doesn't, with a reason label. Unowned land is dimmed, with its plot price written over it. The Checks list uses green, amber and red lines.

## Do's and Don'ts

**Do**
- Use the role tokens (`--teal`, `--line` …), so both looks keep working. A new colour needs a dark and a light value that pass 6:1 on `{colors.panel}`.
- Keep the screen mostly mute and spend colour on state. If everything is teal, nothing is.
- Pair every colour with a word or symbol (○ ◐ ●, ✓ ✗, CRASH, MAYDAY). Never use colour alone.
- Show secondary numbers in hover tooltips rather than on the panel (`cursor: help` marks them).
- Give every interactive element a visible 2 px focus outline (`{components.focus-ring}`; amber inside amber dialogs) and a 36 px minimum height.
- Keep the 3D airfield realistic: real airport paint, real light, aircraft at true scale. The UI's style stops at the chrome.

**Don't**
- Don't add drop shadows, gradients (the Main Menu's radial glow is the one exception), or rounded pills.
- Don't put labels on aircraft on the map. The strips carry flight details.
- Don't use a second typeface in the console, or go below 11 px.
- Don't use `{colors.pick}` for anything except "what the Player picked", or `{colors.blue}` and `{colors.violet}` outside charts.
- Don't hard-code hex values in `style.css` rules or inline styles. Labels floating over the 3D map (placement ghosts, plot prices, stand marks, the performance overlay) use `{colors.chip-bg}` and `{colors.text}` like the map chips, so they follow the look too.
- Don't let `DESIGN.md` and `style.css` drift. A change to one updates the other in the same change (see `CLAUDE.md`, "Keep the design docs in step with the game").

## Open questions

- **Companion `EXPERIENCE.md`** (screen states, flows and microcopy voice): deferred until a new screen needs it.
