# Game design: the game as it is built

This is the spec of **Airport Auto Battler as it plays today**, written so the game could be rebuilt on another stack
(e.g. Godot) without reading the TypeScript. Terms are defined in [`CONTEXT.md`](../CONTEXT.md); why things are the
way they are lives in [`adr/`](adr/), and the prototype logs under [`prototypes/`](prototypes/) are history.
Content lists are in [`v1-content.md`](v1-content.md), Unlockables and Boosts in [`meta-progression.md`](meta-progression.md).

Exact tuning numbers live in plain data tables in `src/sim/` (named below as `file → TABLE`); a port copies those
tables as they are. Numbers quoted here are the current values.

## The loop

A **Run** is up to 4 Weeks of 7 Days (`run.ts → WEEKS_TO_WIN`). Each Day is **Plan Mode** (buy and build, read the
Forecast and Run Calendar) followed by a **Live Day** the Player watches but does not steer, except with Emergency
Actions. At speed the Day is meant to be read, not followed plane by plane: Highlights slow it down for what matters,
and the Day report says where the Day went (its Bottlenecks) and can replay any stretch of it. Missing one Daily Quota
loses the Run ([ADR 0002](adr/0002-daily-quota-loss-condition.md)); surviving Week 4
wins it, and the Run may continue in Endless mode. Every Day ends with a Day report; a won Week (Weeks 1–3, and every
Endless Week) is followed by the pick of an Airline Contract; a finished Run ends on the Score Screen, which turns
Score into Air Miles for the meta-progression.

## Time

- A Day runs 05:00–24:00 in fixed steps of 15 in-game seconds (`clock.ts`). At 1× a Day lasts about 2.5 real minutes
  (1× is 450× real time); speeds are pause, Live (real time: one game minute per real minute, for watching traffic),
  1×, 2×, 4×, 8×. The last of 1×–8× played at is remembered for the next Day. Aircraft are drawn gliding between
  steps, so they move smoothly even at Live speed.
- Auto-slow (option): while any aircraft is landing or taking off, the game runs at 1×.
- Highlights (option, on by default): at 2× and faster a Highlight slows the Day to 1 game minute per real second for
  2.6 real seconds (see Bottlenecks, Highlights and Replays).
- Operating hours (`simTuning.ts → HOURS`): no Movements before 06:00; from 20:00 (dusk) only Lit or ILS Runways
  work; no new arrivals after 22:00; anything still airborne at 24:00 is Diverted (Curfew). An aircraft still rolling
  out from its landing at 24:00 has touched down: it counts as a Movement (in the 23:00 hour) and stays overnight;
  one that was about to go around is Diverted (Curfew), and one about to crash crashes (blocking no Runway); neither
  counts as a Movement. A landing that counts is also counted as landed (the Day report, Large landings for the Score).
- **Overnight aircraft in the morning** take a free fitting Stand they can reach; with none free they wait in a
  Holding Bay (already landed), and only with no Bay either do they arrive from the air when operations start. None of
  them pays its Arrival Fee a second time.
- **Night departures:** after dusk a departure only leaves its Stand for a fitting Lit or ILS Runway. One already
  taxiing to, or holding short of, a Runway that can't be used at night goes to a reachable fitting Lit/ILS Runway
  instead; if there is none it turns round to a free fitting Stand (else a Holding Bay), stays
  overnight and leaves the next morning.
- When the game's tab is hidden the browser stops drawing, so the Day pauses; the Options switch "Keep the Day running
  while the game's tab is hidden" runs it on in the background instead; a Day that ends there is booked (saved, Air
  Miles paid) at once, and its report waits for the Player. Browsers wake a hidden tab's timers as rarely as once a
  minute; each wake-up catches up on up to two minutes of real time, in short slices (Auto-slow still slows for each landing).
- The Day ends early once nothing more can happen (last departure gone, the rest parked overnight).
- The game is deterministic: one Run Seed (shown, copyable, replayable) drives every random roll through a seeded RNG.
  A seed is a whole number from 1 to 4,294,967,295 (the rolls use 32 bits); a larger one typed is refused. The seed
  field takes "42", "Seed 42" or a whole pasted bug-report line ("Seed 42 · Week 1 · …"); anything else ("1.5",
  "12abc") is no seed, never some other one: New Run then stays on the Main Menu and says the field holds no seed
  (only an empty field starts a random Run).
- **Daily Challenge** (Main Menu, under New Run; `app/daily.ts`): one Run a day on a seed made from the date in UTC
  (a 32-bit FNV-1a hash of the date, so the same day everywhere), so everyone plays the same airport, Schedule and
  Twists. It starts without Unlockables or Boosts, so results compare, and otherwise plays like any Run (it pays Air
  Miles, can be saved and continued, and a won one can go on into Endless Mode). The button names the date and the
  best Score on it in this browser ("not played yet" before the first). The bug-report info adds "Daily 2026-12-05".
  The Score Screen of a Daily Run adds a Daily Challenge box: whether this is the best on that date so far (else the
  best), and a result line with a Copy result button: "✈ Airport Auto Battler · Daily 2026-12-05 · ✗ Lost · Score
  34,600 · 9 Days · 512 Movements" (🏆 Won, or ♾ Endless after Endless Mode). The best Score per date is kept in the
  browser for the 60 newest dates, apart from the Run and the Air Miles.
- If something breaks, a notice says what and gives the bug-report info (Run seed, Week, Day, build and the error):
  copied at once when the browser allows it, else the notice stays, with a Copy button, until it is closed.

## The map

- A tile grid (`layout.ts → WORLD`): 96 × 64 tiles, cut into square Land Plots of 16 × 16. The Run starts owning
  plots 0–2 × 0–1 (48 × 32 tiles); more plots are bought in Build Mode, each bordering owned land, at a flat 20,000
  each (`BUILD_COSTS.plotBase`; Cheaper Land Boosts lower it). Plots used to cost 24,000 × how many had been bought,
  which put a second Runway (about 4 plots) out of reach before Week 3.
- **Starting Airport** (`layout.ts → startingAirport`), laid out to grow: a Medium Asphalt Runway (x 6–41, rows
  24–27) with a connector at each end, a parallel Taxiway (rows 18–20, x 6–41), and an apron lane (rows 11–13,
  x 7–43) joined to it by two links (x 15–17 and x 33–35). Along the apron, west to east: the ATC Tower (x 2–4), the
  Terminal (x 8–17) with 2 Small + 1 Medium Stands attached and room under it for one more, then 12 tiles of **room to
  grow between the two buildings**: two Terminal wings eastward (x 18–23) and two Cargo Hub wings westward
  (x 24–29); then the Cargo Hub (x 30–36) with 1 Medium + 1 Small, and a Small and a Medium Holding Bay (x 39–43). The apron lane already runs the whole frontage, so
  growing the buildings needs only wings (3 × 4, free to build, no Unlockable) and the Stands under them: the
  first place to expand, before Stands away from the buildings or a new pier. (The buildings sit near the middle so taxi routes to the
  Runway stay short; a first version with them at the west end cost the balance lab's players several Days.)
- Structures are axis-aligned tile rectangles: Runway, Taxiway, Terminal, Cargo Hub, Stand, Holding Bay, ATC Tower,
  Support Buildings (Ramp Agent Station, Admin Office, Airline Office, Fire & Rescue Station, Fuel Farm, De-icing Pad).
- **Taxiways** are 3 tiles wide. Touching collinear Taxiway pieces merge into one; so do Terminal or Cargo Hub wings of
  the same height. A Taxiway costs 600 and 2 Upkeep a Day per tile (`build.ts → BUILD_COSTS`, `run.ts → UPKEEP`), and
  only for tiles that are not Taxiway yet: drawing over a Taxiway is free, Upkeep counts each tile once where Taxiways
  overlap, and Demolish refunds the tiles no other Taxiway covers.
- **Drawing a Taxiway** (`build.ts → snappedTaxiway`): the tool shows the 3-wide strip under the cursor before the
  drag. A drag makes a straight strip along its longer axis, centred on the row (or column) where it started, then
  fitted to what is there: if a parallel Taxiway (longer than it is wide) lies within 2 tiles of that centre line and
  the strip touches or overlaps it along its length, the strip moves onto that Taxiway's centre line (so it extends
  or doubles it instead of standing one tile off); and an end that stops inside, or one tile short of, a Taxiway
  crossing its way is stretched across that Taxiway's full width (a clean junction).
- **Stands** are 3 tiles deep and 2 / 3 / 4 wide (Small / Medium / Large); Holding Bays use the same footprints
  (`build.ts → FOOTPRINT`). Each opens on one side, its **facing**, onto the Taxiway tile right in front of the middle
  of that side. On placement the facing is chosen automatically: the side with a Taxiway in front, preferring the side
  away from its building. The footprint turns with the facing.
- **One kind of Stand**, buildable anywhere, at one price per size. A Stand is **attached** when
  it shares at least one full tile of edge with its Terminal or Cargo Hub (wings count), on any side: full-speed
  Turnaround, and it moves with the building. Away from it, Turnarounds take 15% longer per tile of gap to the nearest
  building of its kind (`layout.ts → standGap`: the larger of the gaps across and along, at least 1 when it doesn't
  share an edge), at most twice as long (`simTuning.ts → TIMINGS.standDistancePerTile`, `standDistanceMax`; ×2 with
  no such building at all). Build Mode shows a Stand being placed away from its building in amber, with "6 tiles from
  the Terminal: Turnaround +90%" on its label and in its checks, and outlines every built Stand away from its building
  in amber with its "+90%". A Terminal or Cargo Hub can't be demolished while Stands are attached to it. (This
  replaced Contact and Remote Stands: Remote Stands were an Unlockable at 75% of the price and 2× Turnaround; owners
  got its 300 Air Miles back.)
- Build Mode tools: Taxiway, Stands, Holding Bay, Runways, Buildings, Land, Move, Demolish. Tools with variants show
  them as small tiles under the tools, grouped (Stands: Terminal / Cargo, each Small / Medium /
  Large; Holding Bays by size; Runways: new 09-27 or 18-36, Medium or Long, Grass strips, Lengthen; Buildings: main
  Terminal / Cargo Hub, wings and Support Buildings). Each tile has a top-down picture, its name and its price;
  tiles that are locked or cost more than the money left after pending changes are greyed out and can't be picked.
  After something is placed the cursor is free (nothing follows it) until the next tool or tile is picked; Demolish
  stays on so several things can be cleared in a row.
- **Main buildings:** a whole Terminal (10 × 4 tiles) or Cargo Hub (7 × 4) can always be built, anywhere and as
  many as wanted, standing alone and with no Unlockable (`build.ts → MAIN_BUILDING`). A wing (3 × 4, smaller) joins a
  building of its kind it touches, or stands alone as a small building of its own (flagged in amber); it needs no Unlockable (the Terminal wing and Cargo Hub wing Unlockables were retired
  and their 400 Air Miles each refunded). Price 1,500 per tile. (The Second Terminal Unlockable was
  retired; owners get its 1,500 Air Miles back.)
- **Runway end zones:** nothing (Taxiways included) may be built past each end of a Runway, across its full width,
  as deep as the Runway is long: 4 tiles for a Grass strip (or any Short Runway), 8 for a Medium and 12 for a Long
  Runway (`layout.ts → RUNWAY_END_CLEAR_TILES`); a new or lengthened Runway also needs its own end zones clear (a
  Medium Runway lengthened to Long needs 12). The zones may reach into land not bought yet, or off the map. Build Mode
  shows them as red hatching. Anything already standing in a zone when it grew (a save from before the zones were
  deepened) stays and keeps working.
- **Zoom and pan in Build Mode:** the wheel or a pinch zooms toward the cursor (from the whole map down to about 12
  tiles across); the right or middle mouse button, Shift-drag or two fingers move the map; the left button (or one
  finger) builds.
- **Build freely, in any order:** nothing has to be connected first. A Taxiway may stand alone, joined to nothing; a
  Stand or Holding Bay may go where no Taxiway runs past it yet; a wing may stand away from its building. Such
  placements are allowed and only flagged in amber in the checks and the ghost ("Not joined to a Taxiway or Runway
  yet", "No Taxiway in front yet: unused until one runs past it", "Stands alone"). Until it is connected a piece does
  nothing: aircraft only use Stands and Holding Bays they can reach from a Runway and leave by, and the Schedule only
  counts reachable Stands (`taxi.ts → reachableSpotsOf`), so a Stand planned ahead brings no flights yet. Likewise it
  only counts Runways with Taxiway connectors, and a Grass strip only for Small aircraft. An aircraft only ever taxis to
  a Stand, Bay or hold point it can reach from where it stands; where the Taxiways are split into parts that don't
  join, it waits (on its Stand, holding short, or by its exit after a Mayday) rather than take one it can't reach. When a build
  is confirmed, every Stand or Holding Bay with no Taxiway at its open side turns to open onto one if a Taxiway now
  runs past another side with the same footprint (a square Medium spot any way; Small and Large ones the opposite
  way) (`build.ts → faceSpots`).
- Build Mode: placements are checked (owned land, no overlap, crossing no Runway, Runway end zones) and priced before they are
  confirmed; Demolish refunds what building the same thing again would cost (so removing and rebuilding is free; with
  Cheaper Taxiways a Taxiway refunds its discounted price); Move keeps a structure and re-checks it at the new place.
  A Runway can't be demolished if it is the last one, and no change (demolishing or moving a Runway or one of its
  connectors) may leave no Runway aircraft can use (with Taxiway connectors). In Debt nothing that costs money can be built
  or upgraded, but demolishing (step by step too) and free changes (Move, a free Land Grant plot) still can; a refund
  that brings the money back to zero or more pays off the Debt at once, also for the next change in the same visit.
  Changes are pending until confirmed. Leaving Build Mode (switching to Overview or pressing Start Day) with pending
  changes asks: build them (if they can't be built, the reason shows and the Player stays), discard them, or keep
  building.

## Taxiing

- The taxi network is every Taxiway tile; routes are cheapest paths over 4-connected tiles where a step along the
  **centre line** (the yellow line: the middle row/column of each strip, extended into the strips it joins) costs 1 and
  any other tile 6, so aircraft keep to the yellow line and leave it only to turn into a Stand or onto a Runway connector.
  A route into a Stand ends
  with a straight walk from the entry tile to the Stand's centre; aircraft park nose-in, facing away from the open side.
- Aircraft taxi at 6 tiles per minute on straight Taxiway (`TIMINGS.taxiTilesPerMinute`), Large aircraft 15% slower
  (`taxiSpeedFactor`), all slower under the Taxiway-works Twist. A tile where the route turns takes longer to cross
  (`turnTileCost`: 1.3 tiles' worth for Small, 1.6 Medium, 2 Large), as real airliners taxi at about 20 kt straight
  and 10 kt in turns, wide-bodies the most carefully.
- **Taxi Incidents**: the more aircraft taxi at once, the likelier one is stopped by an Incident (lowered by Ground
  Radar). Only aircraft on the move count; ones standing in a queue don't. It stays put for the blockage time (20 min, shortened by the Fire & Rescue Station). While it stands there
  it **closes the whole width of the Taxiway around it**. Every other aircraft whose route runs through the closure
  first looks for a detour round it; if there is none, it stops just short of the closure and waits. Later aircraft
  queue behind the ones already waiting (each only waits for those that started waiting before it, so queues never
  lock up), and all carry on once the Incident is cleared. Waiting aircraft show "Waiting" on their flight strip.
- **In-trail spacing:** every aircraft on the Taxiways claims the tiles round it (2 tiles for Large aircraft, else 1).
  A taxiing aircraft stops short of any aircraft ahead on its route that stands still (holding short, taking off,
  stopped by an Incident), goes the same way, or waits in line and started waiting before it did. So departures line up
  behind the hold point instead of stacking, and lines never wait on each other in a circle. An aircraft taking off
  keeps its hold point claimed until it is airborne or has left the Runway.
- **No passing head-on:** two aircraft that would reach the same tile in opposite directions within 3 tiles' worth of
  taxiing of each other, within the next 16 tiles, would meet. One gives way: the one not yet on the other's path, else the one that has another
  way round, else the one with the later id. It takes another Taxiway if there is one (crossing the other's path only
  well before or after it), otherwise it waits short of the other's path until it has passed. The way round must
  keep clear of the other's whole Taxiway: moving over into the next row of the same 3-wide Taxiway and passing
  doesn't count.

## Runways, wind and direction

- **Designators** (`layout.ts → runwayNames`): horizontal Runways are 09/27, vertical ones 18/36, numbered for the
  direction aircraft land. Parallel Runways get letters as seen on approach (ICAO): two L R, three L C R; from four on
  they are split into groups of up to three and each further group takes the next number (09L 09R 10L 10R). The letter
  swaps at the other end (09L is 27R). The names are painted on the Runway ends (number upright for the landing pilot,
  letter under it), shown on the hold-short signs ("09L-27R") and in the Runway chip.
- Lengths Short / Medium / Long are 24 / 36 / 48 tiles (`BUILD_COSTS.runwayTiles`); a Runway fits aircraft up to
  Small / Medium / Large. **Paved Runways are Medium (80k) or Long (160k); Short is only the Grass strip** (12k, no
  Unlockable): Small aircraft only, daylight only, Pilot Errors ×1.3, never lit, and it can't be lengthened (a longer
  Runway has to be built paved). A paved Runway can be lengthened to Long for the price difference, on either end:
  clicking its west (north) half grows it that way, its east (south) half the other way; the far end stays put.
  Surfaces: Grass, Asphalt, Lit (night operations), ILS (bad-weather landings, fewer Pilot Errors). The Runway Surface
  is an airport-wide upgrade: buying the next level (Asphalt → Lit → ILS) upgrades every paved Runway, and a new paved
  Runway is built with the airport's surface; Grass strips stay Grass. (Paved Short Runways were dropped: they did
  what a Grass strip does. Ones already built keep working and can be lengthened. The Grass strip Unlockable was
  retired; owners get its 300 Air Miles back.)
- **Wind** (`wind.ts`) is random per Day, sampled every 30 minutes and drifting slowly; the Wind Shift Twist turns it
  round. Each Runway lands and takes off into the wind: once the tailwind for its current direction exceeds 5 kt it
  changes direction, and no Movements use it for a 5-minute changeover.
- **Runway Exits**: smaller aircraft need less Runway (`taxi.ts → ROLL_TILES`: 12 / 30 / 44 tiles). A landing aircraft
  leaves at the first connector past its roll distance, measured from the threshold in use. Departures hold short at
  the first connector of the active direction, or make an **Intersection Departure**: any later connector with at
  least the aircraft's takeoff run of Runway ahead (`taxi.ts → TAKEOFF_TILES`: 18 / 30 / 44 tiles) may be used, and
  the departure taxis to whichever of these hold points is the shortest taxi from its Stand. The Tower clears
  departures in the order they reached a hold point, whichever one it is. If the Runway turns round, a departure whose
  hold point no longer has enough Runway ahead goes to the new full-length hold point.
- **Clear exit before landing:** a landing aircraft can take any connector past its landing roll, in the order it
  reaches them; it takes the first that is clear and rolls on past blocked ones. An exit is clear when the first 6
  tiles of the taxi route from it hold no aircraft that is stopped, holding short or waiting in line, no departure is
  on its way to hold short there, and no Incident closes the way to the Stand without a way round. The Tower only
  clears a landing when some exit is clear; otherwise the arrival stays in Holding and the Runway goes to waiting
  departures. If every exit gets blocked while an aircraft is on final, it goes around.

## Flights and ATC

- The Schedule (`schedule.ts → SCHEDULE_RULES`) makes the Day's arrivals from Demand (30 flights + 20 per Week, scaled
  by weekday, ×2 on the Saturday Rush Day), split by Traffic Mix and Purpose and capped by fitting Stands (8–10
  arrivals per Stand by Size Class) and Runways. On the first three Days of a Run, a flight that finds its Stands full
  comes as a Small aircraft instead if Small Stands have room, so an airport left as it is gets through its first Days
  (balance target: unbuilt, it survives at least the first two Days and is lost within the first two Weeks).
- Phases: scheduled → holding → landing → taxi in → (Holding Bay) → on Stand (Turnaround 25 / 40 / 60 min) → taxi out →
  hold short → takeoff → departed; or crashed / diverted.
- The ATC Tower gives each Runway to one aircraft at a time with Runway Separation (landing 4 → 2 min, takeoff 3 →
  1.5 min, improved by Radar and Controller Training). A landed aircraft takes the next free fitting Stand in landing
  order, the smallest that fits first (a bigger one only when no smaller one is free), else a free Holding Bay (also
  smallest first); if neither is free it keeps holding. Low-fuel aircraft get priority; a departure
  held short over 3 minutes goes before normal arrivals.
- **Holding fuel**: each arrival rolls the minutes it can wait in Holding (`schedule.ts → holdingFuelMinutes`): Small
  30–50, Medium 35–55, Large 45–75 (+5 with a Fuel Farm). Real flights hold on their contingency fuel (at least 5% of
  the trip, so long-haul aircraft can hold longer) plus extra fuel the airline loads; alternate fuel and the 30-minute
  final reserve are what they divert on. An aircraft that runs dry while no fitting Runway is usable is Diverted.
  One that runs dry in Holding crashes away from the airport: no Runway is blocked.

## Safety

- Each landing and takeoff rolls ATC Error (1.25%, −15% per Controller Training level, +40% per aircraft over Radar
  capacity) and Pilot Error (0.75%, by surface). An error becomes Go-Around 80% / Incident 19% / Crash 1% on landing,
  Rejected Takeoff 85% / Incident 14% / Crash 1% on takeoff (`simTuning.ts → SAFETY`).
- **Rejected Takeoff** (also the takeoff Incident): the aircraft accelerates, aborts and brakes to a stop within its
  roll distance from where it lined up (`ROLL_TILES` 12 / 30 / 44: a Small aircraft stops early, a Large one uses
  nearly all of a Long Runway), leaves at the next connector past that point (or the last one) and taxis back to the
  hold point with the shortest taxi, joining the end of the departure queue.
- **Stories:** every Go-Around, Rejected Takeoff, Incident and Crash gets one line saying what happened, shown in the
  alert and the Day report (`stories.ts → STORIES`): Tower-caused or crew-caused for landings and takeoffs (a vehicle
  on the Runway, a blocked radio call; wind shear, a bird strike, an engine fire warning), and ground trouble on the
  Taxiways (a broken-down tug, a fuel truck in the way, debris). The line is picked from the event itself (seed,
  flight, time), never from the Day's random rolls, so it changes no outcome and a replayed seed tells the same story.
- **Blockages are the only penalty:** Incidents and Crashes cost no money. They block their Runway (or, for a Taxiway
  Incident, the Taxiway round the stopped aircraft) for a time set by the aircraft's Size Class (`simTuning.ts →
  SAFETY.blockMinutes`, Small / Medium / Large): Taxiway Incident 10 / 15 / 20 min, Runway Incident 15 / 20 / 30,
  Crash 45 / 60 / 90; each one varies ±30%, picked from the event itself (seed, flight, time) so it draws nothing
  from the Day's random rolls. Fire & Rescue levels cut blockages to as little as 20%. They work, and cost Upkeep, only
  while a Fire & Rescue Station stands; demolishing it keeps the levels bought for a new one. The alert says until when the
  Runway or Taxiway is closed. (Tried against flat 20 / 60 min and a harsher table on 20 unbuilt Runs: the table by
  size played the same as flat times; the harsher one lost a Run on Day 1.)
- From Radar 3/4 the game pauses before an imminent Crash and a second roll can save the aircraft: a saved landing goes
  around, a saved takeoff is rejected, and a saved Mayday landing (no fuel to go around) gets down safely. The game can also
  pause on Incidents, Crashes and Diversions (option, off by default: Highlights show them without stopping the Day).

## Emergency Actions

Rush Turnaround (Ramp Agent Station), Manual Divert (Admin Office), Priority Landing (Airline Office), each with a
cooldown (`simTuning.ts → ACTIONS`).

## Bottlenecks, Highlights and Replays

The Live Day at 8× lasts about 20 real seconds, too fast to follow single aircraft. Instead the game records where and
why aircraft lost time, shows it on the map while the Day runs, and explains it in the Day report, where any stretch
of the Day can be watched again. Tuning: `analysis.ts → ANALYSIS`.

- **Waiting** (`waits.ts → waitsOf`): every step, from 06:00, each aircraft that is not getting on with its Day is
  counted under one cause (15 in-game seconds each):
  - **Stands full**: in Holding with a usable Runway but no fitting Stand or Holding Bay free, or in a Holding Bay
    waiting for a Stand (or a Mayday waiting by its exit with nowhere to park); counted per kind of Stand it needs
    (Purpose × its Size Class, e.g. "Medium Terminal Stands").
  - **Runway queue**: in Holding with somewhere to park, or holding short, while a fitting Runway is open (waiting for
    Runway Separation, other traffic, a clear exit).
  - **Runway closed**: in Holding or holding short while no fitting Runway can be used (Crash or Incident blockage,
    Twist window, wind changeover, dark without lights).
  - **Taxiway Incident**: taxiing but stopped by a Taxiway Incident, or waiting in line while one is in force.
  - **Taxiway jam**: taxiing but standing still otherwise (in-trail spacing, giving way head-on).
- **Bottlenecks** (`analyseDay`): one per kind of Stand waited for, one for the Runways (named after the one waited for
  most, with the share of the Day it was busy with a Movement or its Runway Separation), one each for Runway closed,
  Taxiway jams and Taxiway Incidents, and "No Lit Runway after dusk" when evening arrivals diverted at 20:00. Each has
  the aircraft-minutes waited and the **Movements lost**: 2 for every aircraft that diverted, given to the cause it
  waited longest for (an aircraft that diverted at dusk without waiting goes to "No Lit Runway"; diversions the Player
  chose count too). A Bottleneck is listed when aircraft waited 15 minutes or more for it, or it lost Movements; they
  are ranked by minutes waited + 30 × Movements lost. Each has a line on what happened, a fix (more Stands of that
  kind, a Holding Bay if there is none; Radar, Controller Training or a second Runway; Fire & Rescue, ILS or a second
  Runway; a way round where aircraft jam; Ground Radar and Fire & Rescue; buy Lit) and its **worst stretch**: the
  15-minute slice of the Day where it was worst, replayed from 5 minutes before it for 20 minutes (never before
  06:00), with the camera on the kind of Stand (the middle of those Stands), the Runway, or the tile where most
  aircraft stood still in that slice.
- **Did my fix work?** (`fixCheck.ts`): every Day remembers its worst Bottleneck in brief (its cause, minutes waited,
  Movements lost) and how many flights came. From the second Day on, the report's Summary (and Plan Mode's Last Day
  tab) shows "Yesterday's worst: …" above "Where the Day went", with how the same cause did today: **Fixed** (not a
  Bottleneck any more), **Better** (its weight, minutes waited + 30 × Movements lost, at most 75% of yesterday's),
  **About the same** or **Worse** (at least 125%), with yesterday's and today's numbers, whether it is still the
  worst, and how many more or fewer flights came today (a busier Day can undo a good fix). A cause is the same when it
  is the same kind of Bottleneck and, for Stands, the same kind of Stand (Runway queues match whatever the Runways are
  called, so a new Runway still compares).
- **Fix-it** (`fixIt.ts`, `build.ts → suggestStand`): each Bottleneck card in the Day report (while the Run goes on)
  and in Plan Mode's Last Day tab has a 🔧 button that takes the Player to its fix. **Stands full** ("Place the
  Stand") opens Plan Mode's Build tab with that kind of Stand picked and a ghost of it already in the best free spot,
  the map zoomed to it: of every spot on owned land with a Taxiway in front that passes the placement checks, one
  without warnings first, then the closest to its building (attached first: the fastest Turnaround), then the closest
  to the building's middle. The ghost stays there (the cursor doesn't move it) until it is clicked or "Place it here"
  is pressed, which adds it to Pending like any placement (nothing is bought until Confirm); a click elsewhere on the
  map lets the ghost follow the cursor again. With no spot that fits, a line says to lay a Taxiway or buy a Land Plot
  first. **Taxiway jams** ("Draw a Taxiway") open the Build tab on the Taxiway tool with a line on what to draw. The
  others ("Show upgrades") open the Overview with the upgrades that help outlined in amber, the first one that can
  still be bought scrolled into view: Runway at capacity → Radar, Controller Training; Runway closed → Fire & Rescue,
  Runway Surface; Taxiway Incidents → Ground Radar, Fire & Rescue; No Lit Runway → Runway Surface. From the Day
  report, an Airline Contract pick still comes first. A Stands Bottleneck saved before this was added has no button.
- **Highlights**: found as the Day plays (`analysis.ts → findMoments`): every Crash, Runway or Taxiway Incident,
  Mayday and Go-Around (with where it happened), Diversions not chosen by the Player, the Holding stack reaching 4, 8,
  12, 16 or 24 aircraft (again only after it dropped below 4), 3 or more aircraft waiting for the same kind of Stand,
  and a jam: 3 or more aircraft standing still within 6 tiles of each other ("Departure queue" when all of them hold
  short). The same kind of build-up in the same place is called out again only after 45 game minutes. Each new one
  shows its caption over the map for 1.8 s. With Highlights on and the speed at 2× or more, a Crash, Incident, Mayday,
  jam, Stands or Holding Highlight also slows the Day down (above) and the camera glides (0.6 s) to look at it from
  150 world units, then back to where it was; not more often than every 6 real seconds, and the camera is left alone
  for 4 seconds after the Player drags or zooms it.
- **Waiting now** (Live Day, over the map): the number of aircraft in Holding with a ◎ for each (amber from 4, red from
  8), and how many aircraft are waiting right now for each cause, with its icon (▣ Stands, ═ Runway, ⛔ closed, ⋯
  Taxiway, ⚠ Incident).
- **Congestion overlay** (option, on by default): every tile where an aircraft stands waiting on the ground gathers
  heat (1 per aircraft per step) that halves every 4 game minutes; tiles with at least 3 heat get a soft square 3 × 3
  tiles round them, from amber to red as the heat reaches 30. Stands of a kind that aircraft are waiting for are tinted
  red, stronger with more aircraft waiting (0.25 + 0.15 per aircraft). Hidden between Days.
- **Replays** (`replay.ts`): the Day keeps a copy of its state every 15 game minutes and every input of the Player
  (Emergency Actions, low-fuel choices, Alerts answered, the pop-up option changed), each with its minute. A replay
  starts from the copy before the wanted minute and plays on, applying the inputs at the minutes they were made, so
  it shows exactly what happened. It plays at Normal (1.5 game minutes per real second), Slow (0.5) or Fast (4), with
  the flight strips, Tower panel, Waiting now and the overlay as they were (Alerts not shown, Emergency Actions do
  nothing), and stops at its end. Its bar shows the time, a progress line, what to watch for, and Pause/Play, the
  speeds, Again and Back to report (Esc). Replays exist only for the last Day played, from its Day report and from
  Plan Mode's Last Day tab (the airfield shown as it was that Day), until the next Day starts or the page is reloaded.

## Low fuel and Mayday

- When a Holding aircraft's fuel drops below 10 minutes the game always pauses (whatever the Radar level or the
  pop-up option) and the Player chooses:
  - **Divert:** it leaves at once. No fees, no Movement, no fine.
  - **Mayday landing:** it lands next. Every Runway stops for it: no other landing or takeoff starts anywhere until it
    is down. Its landing rolls the usual error chances, but a Go-Around becomes a Crash (no fuel to try again). It
    lands even with no Stand or Holding Bay free and then waits by its exit until one frees up, standing aside: other
    aircraft taxi past it as if it weren't there (otherwise it could block the aircraft holding the very Stand it waits
    for, and nothing would move again that Day). Several Maydays land in the order they were declared.
- An aircraft that reaches 5 minutes of fuel while no fitting Runway is usable is still diverted automatically.

## Economy, Quota and Twists

- Money starts at 30,000 (`run.ts → STARTING_MONEY`). Each flight pays an Arrival Fee when unloading finishes and a
  Departure Fee on takeoff (`aircraft.ts → AIRCRAFT_TYPES`). Upkeep is paid at 24:00 (`run.ts → UPKEEP`). Prices are in
  `build.ts → BUILD_COSTS` and `plan.ts → PRICES`. Prices are fixed: a fifth Medium Stand costs what the first did.
  (Costing each extra copy 25% more was dropped as confusing; a typical Week-2 expansion of two Medium Stands, a
  second Medium Runway and a Large Stand costs about 148k instead of 188k.)
- Daily Quota: 75% of the Day's Demand in Movements, 90% on the Sunday Boss Day.
- **Quota Pledge** (`pledge.ts → PLEDGE`): in Plan Mode, before a weekday (not the Boss Day), the Player may raise the
  next Day's Quota with a slider, from the normal Quota up to every Movement the Day's Demand wants (two per flight);
  never below the normal Quota. The pledged number is then the Day's Quota in the Live Day's Quota bar.
  - Met: each pledged Movement above the normal Quota earns 0.25 Movement of **Boss Relief**, taken off that Week's
    Boss Quota (rounded down), at most 15% of it. Relief is kept through the Week and spent on the Sunday.
  - Missed, but the normal Quota met: the Run goes on; it costs $500 per Movement short of the pledge and wipes the
    Boss Relief earned so far that Week. Below the normal Quota the Run is lost as always.
  - The slider's card says what the pledge earns if met and costs if missed, and gives a rough hint from recent Days:
    the lowest and highest share of their possible Movements the last 3 Days reached, applied to the next Day's most
    Movements possible ("Recent Days suggest about 62–68"); none before the first Day. On the Boss Day the card shows the
    Relief earned instead, and the Quota everywhere (Forecast, Calendar's current Day, Live Day) is the relieved one.
  - The Day report's Quota line reads "✓ Pledge met" (with the Relief earned) or, amber, "⚠ Pledge missed" (with the
    Money and Relief lost). Stretch goals stay measured from the normal Quota.
  - The pledge is cleared when the Day ends. Money and Score rewards, pledging below the normal Quota and losing the Run
    on a missed pledge were tried in the balance lab and left out (`docs/balance-lab.md`).
- **Quota bar** (Live Day top bar; `liveView.ts → quotaProgress`): Movements so far against the Quota, with a marker
  for the **pace**: the Movements the Quota needs by now if they come when the Schedule brings them. Each scheduled
  arrival is expected at its time and its departure a typical Turnaround + 15 minutes later (an aircraft parked
  overnight leaves in the morning), and the pace is the Quota × the share of the Day's expected Movements due by now
  (a steady pace from 06:00 to 24:00 when nothing is scheduled). So a morning bank raises the pace early, and the
  Player sees a Day falling behind while there is still time. Beside the count, in words: "▲ 3 ahead", "on pace" or
  "▼ 5 behind" (amber, the bar too), and "✓ met" (green). Its tooltip adds the projection: the Movements by 24:00
  if the rest of the Day goes as it has so far (the Movements so far × expected for the Day ÷ expected by now, once at
  least 5 and a tenth of the Day's Movements were expected). The hour bars below the map show the same expected
  Movements per hour against those done.
- **Stretch goals** (`stretch.ts`): Bronze, Silver and Gold targets above the Quota, at 30%, 60% and 90% of the way
  from the Quota to every Movement the Day's Demand wants (two per flight). Each one reached pays extra Score
  (500 / 1,000 / 2,000 × the Week number), so Air Miles, never Money; missing them costs nothing. A tier that would
  need no more Movements than the one below is dropped (a low-Demand Day can have fewer than three). Shown in the
  Plan Mode Forecast under the Quota (Movements and Score for each), in the Live Day once the Quota is met ("✓ met ·
  Silver at 54", then "✓ Gold"), on the Day report's Quota line ("· Silver stretch goal, +1,000 Score") and as a
  Stretch goals row in the Score Screen's totals.
- **Plan Mode Overview** is a dashboard for the next Day, in tabs Overview · Build · Last Day (the Last Day tab shows
  the previous Day's report again, the same as the Day report, replays included).
  - **Money Warnings** run across the top (`plan.ts → moneyWarnings`), worst first, each with an icon, what it costs
    in fees (Arrival + Departure Fees of the flights lost, at the typical fee of their size and Purpose), the fix and a
    button (Buy for an upgrade, else Build): the Quota can't be met (even a perfect Day — two Movements per arrival,
    one per overnight aircraft — falls short: red, first); flights that won't come for want of a long enough Runway,
    a Stand big enough at their building, or because the fitting Stands are booked up (each Stand takes about
    10 Small / 8 Medium / 6 Large arrivals a Day), per Purpose with the sizes; evening arrivals (after 20:00) that
    divert without a fitting Lit or ILS Runway, naming why: a Power outage that Day (nothing to build), the Lit Runway
    has no Taxiway connectors (join it), it is too short for them (lengthen it), or there is none (fix: buy Lit). With none, a green line says nothing costs money.
  - **Forecast** in sections: Quota (Daily Quota, most Movements possible, the Stretch goals), Traffic (Demand, flights coming and turned
    away, peak hour (— when no flight comes), a Passenger / Cargo × S / M / L table), Money (expected fees, Upkeep, net, money after).
  - **Run Calendar**, large: one button per Day with the Quota big, the Demand ("D 30"), marks for Boss Day ♛, Rush
    Day ⇈ and each Twist's family icon (☁ ⚠ ▲), ✓ / ✗ on played Days, a legend under it; locked Weeks show 🔒.
    Clicking a Day shows it in the **Day detail** card below (the next Day at first): Quota, Demand, result or number
    of Twists as tiles, each Twist with family, Severity and description, and what Rush and Boss Days mean.
  - **Upgrades** grouped Runways (Runway Surface 💡), ATC Tower (Radar 📡, Ground Radar 🛰, Weather Station 🌦,
    Controller Training 🎧), Safety (Fire & Rescue 🚒), each with its icon, price and effect; **Suggested** keeps the
    tips that are not about money tomorrow (Lit Runways, Radar 3, Fire & Rescue).
  - **Airline Contracts** signed so far, one row each (icon, name, what it gives, any catch), under the Forecast; a
    note when a Land Grant makes the next Land Plot free.
- **Expected money** (Plan Mode Forecast): the fees the next Day earns if every flight that comes is handled —
  each arrival's Arrival Fee, and the Departure Fee of every aircraft that can still leave that Day (its Turnaround
  ends before dusk, or a fitting Lit/ILS Runway works tonight; overnight aircraft count too). Arrivals after 20:00
  with no fitting Lit/ILS Runway divert and earn nothing. Upkeep is taken off for
  the expected net and the money after the Day. Lost fees from Incidents, Crashes and Diversions are not included.
- Twists (`twists.ts`, Severity 1–4 rising with the Week): Weather, Infrastructure and Traffic Surge families, shown in
  advance on the Run Calendar.

## Airline Contracts

A reward for winning a Week that also steers the rest of the Run (`contracts.ts → CONTRACTS`, `CONTRACT_RULES`).

- **When:** after the Boss Day of Weeks 1, 2 and 3 is won, and after every won Endless Week (not after the Week 4
  win itself). Before the next Plan Mode a "Week N won · pick an Airline Contract" screen shows **three** Contract
  cards (icon, name, what it gives, a Trade-off or Growth badge, any catch in amber), a **Reroll** button and a
  **Skip** button worth $10,000. Keys 1–3 pick a card, R rerolls, S skips
  (not with Ctrl, Alt or ⌘ held, and not by holding a key down). The pick is saved with the Run, so it
  waits after a reload.
- **Reroll** (`contracts.ts → CONTRACT_RULES.reroll`): pays for three new Contracts in place of the offer. It costs
  5,000 × 1.6^(Week won − 1 + rerolls already made of this offer), rounded to 2,500: 5,000, 7,500, 12,500, 20,000…
  after Week 1; 7,500 to start after Week 2, 12,500 after Week 3 and on up through Endless (the bonuses grow with the
  Week too). The count starts again with every new offer. It needs the money (no Debt). The new offer is drawn from
  the Run Seed, the Week and the reroll's number (the same Run always rerolls to the same offers), by the same rules,
  leaving out the Contracts just shown while at least three others are left. When a reroll could bring no Contract
  that isn't shown already (late in Endless), the Reroll button is off ("No other Contracts left to offer").
- **The offer** is drawn from the Run Seed and the Week (the same Run always gets the same offer). It never repeats
  a Contract already signed (Signing Bonus and Land Grant may come again), offers Night Mail only when a Lit or ILS Runway
  has Taxiway connectors, holds at most one Trade-off Contract, and offers Trade-off and Growth Contracts only once their Unlockable
  is owned.
- **Strength:** a Contract keeps the tier of the Week it was won in: its bonus is ×1 after Week 1, ×1.25 after Week 2
  and ×1.5 after Week 3 and in Endless (e.g. Freight Partner's Cargo fees +20%, +25%, +30%). Traffic changes and
  catches don't scale.
- **Lasts** the rest of the Run; Contracts stack.
- **Traffic:** a Contract changes which flights the Schedule makes: the Cargo share (×, or a share of Passenger
  flights converted), the size mix (added, then scaled back to 100%), a share of Cargo flights made Large, or extra
  flights on top of Demand (with their own Purpose, sizes, arrival window or weekday). Extra flights show in Demand
  but don't raise the Daily Quota; only Growth Contracts (more Demand) and the Low-cost Base catch (+5%) raise it.
  Flights the airport can't take are turned away as usual, so a Contract pays only once the airport is built for it.
- **Bonus:** fee bonuses multiply the Arrival and Departure Fees of matching flights (by Purpose, size, arrival
  after a time, or a weekday); Turnaround changes by size; or money once / a free Land Plot (the next one bought).
  The Forecast, the expected fees and Money Warnings include them; the Day report says how much of the fees the
  Contracts added.

| Contract | Kind | Gives (tier 1) | Catch |
|---|---|---|---|
| 📦 Freight Partner | standard | Cargo share ×1.5; Cargo fees +20% | |
| 🔁 Cargo Conversion | standard | 25% of Passenger flights come as Cargo; Cargo fees +10% | |
| ✈ Wide-body Deal | standard | +10 points of Large aircraft in the mix; Large fees +25% | |
| 🛩 Regional Shuttle | standard | +20 points of Small aircraft; Small Turnaround −20% | |
| 🌙 Night Mail | standard (needs a Lit Runway) | extra Cargo flights (8% of Demand) arriving 20:00–21:45, only on Days a Lit or ILS Runway with Taxiway connectors works (none during a Power outage), and only in sizes such a Runway serves; Cargo arriving after 20:00 pays +100% | |
| 🏖 Holiday Charter | standard | Rush Day: extra Passenger flights (22% of Demand), their fees +30% | |
| 💰 Signing Bonus | standard | $40,000 once | |
| 🗺 Land Grant | standard | the next Land Plot is free | |
| 🏢 Hub Carrier | Trade-off | Passenger fees +40% | Cargo share ×0.7 |
| 🏗 Heavy Freight | Trade-off | 30% of Cargo flights come as Large; Cargo fees +40% | Large Turnaround +15% |
| 🎫 Low-cost Base | Trade-off | extra Small/Medium Passenger flights (25% of Demand), their fees +15% | Daily Quota +5% |
| 📈 Expansion Deal | Growth | Demand ×1.15 (the Quota rises with it); all fees +15% | |

## Presentation

- **Logo** (`ui/logo.ts`): the Battler Crest. A shield with an amber rim on near-black, a dark green field, the ATC
  Tower in the middle in light teal (white cab glazing, red light on its mast), a silver airliner with a dark outline
  climbing across it (teal cheatline and tail, cabin and cockpit windows, engine) and two teal Runway chevrons at the
  base. It stands large (96 px) beside the name on the Main Menu and small (about 28 px) at the start of the Plan Mode
  header and the Live Day top bar. The favicon (`public/favicon.svg`) is a simpler version that stays readable at 16 px:
  the same shield and colours, the tower and the plane as plain shapes, one chevron.

- **View:** the airfield in realistic 3D (ADR 0003). In a Live Day the map fills the whole window and the top bar,
  flight strips, Tower panel and hour bars float over it (the strips and the Tower panel collapse to narrow rails).
  The camera is free: it starts close over the airport, tilted (about 55° from straight down) and framing most of
  it; dragging turns it round, the right button or two fingers move it, the wheel or a pinch zooms (from about 35 m
  to three times the starting distance), and it can't go below about 20° above the ground or wander far off the map.
  "⌂ View" (key V) goes back to the starting view. Far away the airfield fades into haze under a sky that follows the
  Day. Build Mode looks straight down at the whole map without perspective (tiles stay square) and can zoom and pan
  (Controls). Land Plots not yet owned are dimmed, each with its price as plain text over its middle (hidden when
  zoomed out so far the plot is too small to read). Scale: a tile is 16 m, so Medium aircraft fit their 3-tile Stands at real size.
- **Lighting:** physically based materials (painted metal with a clear coat, glass, concrete, grass), a sun that moves
  from east to west through the Day and casts real shadows, sky reflections on paint and glass, tone mapping and a
  soft glow round lights; at the best quality also soft contact shadows where things meet (ambient occlusion). The sun
  is the strong light and the sky only a weaker, cooler fill, so sunlit and shaded sides differ clearly. Glazing is
  tinted mirror glass: by day it shows the sky (lighter towards the top of each pane, pale blue-grey on the façades,
  pale green on the Tower cab; glass under the Terminal's roof deck is in shade and shows less of it) with its bars
  and floor slabs as matt paint; at night the lit interior shows through.
  The sky the scene reflects is blue overhead, coloured at the horizon (gold at sunrise and sunset) and turns part
  way to a dull ground colour below the horizon (so glass seen from above still reads as sky).
- **Ground:** inside a perimeter fence round everything built (and the landside dressing) the grass is kept short and
  mown in wide light and dark bands running east–west; outside it lies farmland: fields of slightly different greens
  (a few hay-coloured, some with faint rows), soft lusher and drier patches, and fine grass detail close up, so no
  pattern repeats. Apart from the landside's own verge trees and hedges, trees grow only outside the fence: hedgerows of dense bushes along many field edges (a tree every
  so often, sometimes a row of poplars), copses of broadleaves and pines with bushes round their rims, and single
  trees. There are five kinds with lumpy, slightly varied crowns (darker underneath) in several greens and sizes:
  spreading oaks, rounder limes, slim light birches, tall narrow poplars and dark tiered spruces.
- **Landside dressing** (decoration only, rebuilt from the layout whenever it changes; it never affects play, and
  Build Mode leaves it out so free tiles look free): on the
  landside of every Terminal and Cargo Hub (the side away from its airside) runs a two-lane access road, 16 m of dark
  asphalt with kerbs, white edge lines and a dashed centre line, a footpath along the building and street lamps on the
  far verge (glowing at night) with small trees between them; the roads of neighbouring buildings on the same line
  join up. Behind the road a Terminal has a car park (four rows of marked bays, two aisles, entries at both ends,
  most bays taken by cars in everyday colours, a hedge along the back) and a Cargo Hub a concrete lorry yard with
  articulated lorries. One end of the road turns away from the airport as a road running off the map (the fence opens
  for it). At each end of the building a narrow service road (lighter grey asphalt, white edge lines) runs from the
  access road past the building to the apron, with a red-outlined equipment area beside it holding container
  dollies, tugs and ground power units. All of it keeps to free tiles, clear of structures, Runway end zones and a
  tile round each Runway, and is left out wherever there is no room (a building squeezed between others gets no car
  park or service road on that side).
- **Runways** are painted asphalt with
  side stripes, centre line, threshold bars, aiming points, rubber in the touchdown zones and their designators upright
  for the landing pilot. Taxiways are one paved surface of light concrete slabs, the same as the aprons and Stands (only
  Runways are dark asphalt); a Taxiway is 3 tiles wide for aircraft, but
  along a side facing open ground its paving (and its blue edge lights) are drawn half a tile in, so a plain Taxiway
  looks 2 tiles wide, half a Runway; where it meets a Stand, Holding Bay, Runway or another Taxiway it is paved right up
  to it. The outside corners of Taxiway ends and turns are rounded (radius half a tile), and every inside corner of a
  junction or turn has a curved fillet about one tile across. Yellow centre lines
  join with curved corners and curved lead-offs at T-junctions (a line never runs on past a corner or junction into
  the end of the strip it meets) and stop at the hold-short lines (two solid and two dashed
  yellow lines across the drawn paving, with a red sign such as "09-27" beside them).
- **Stands and Holding Bays** are concrete pads with a curved yellow lead-in from the lane in front, a stop bar and
  their number (or B1, B2…) at the open side left of the lead-in line; Stands have a red dashed outline, Holding Bays a
  yellow one. Stands attached to a Terminal get a jet bridge (light grey): a round rotunda on a column by the building,
  on the left of a parked aircraft, with a steel roof cap, a window band and a steel service stair down to the apron along
  the building; from it two telescoping tunnel sections, each with a window strip (the outer one, towards the
  aircraft, a little larger and sliding over the inner one, so the step between them shows), a drive bogie (two legs
  down to a beam on four wheels) under the outer section, dark grey ribbed bellows and a cab with a window band and a
  dark grey canopy. At rest it points out along the Stand, angled away from it; once a Medium or Large aircraft has stopped on
  the Stand it swings out until the canopy meets the aircraft's front left door, the sections lengthening or
  shortening to reach it, and swings back when the aircraft leaves (Small aircraft use stairs: the bridge stays at
  rest). The windows glow warm at night. While an aircraft is on its Stand, ground vehicles stand round it, at real
  size even when the aircraft is drawn smaller: a yellow towbar pushback tractor at the nose (long and low, cab at the
  far end, towbar to the nose gear); per hold a white belt loader (cab beside the low end of a conveyor with yellow
  rails rising towards the aircraft on struts), a yellow baggage tractor (bonnet, open cab with roof) and two to four
  grey carts each carrying an aluminium container with a cut corner and a grey net door; often a white ground power
  trailer with louvres; and for Medium and Large aircraft often a fuel truck under the wing (white cab, aluminium tank
  with ribs and a rail, hose cabinet at the back) and a catering truck at the rear door (white cab, a white box with an
  orange band raised on a scissor lift, a railed platform in front). Every vehicle has a window band round its cab,
  dark tyres with grey hubs, and an orange beacon on the cab roof.
- **Buildings** stand up in 3D at real size (inspired by Berlin Brandenburg Terminal 1, Frankfurt's cargo centres and
  the German standard control tower). Each is turned so its airside faces its Stands or Holding Bays (else a Taxiway,
  else south) and stays inside its footprint, apart from the Terminal's roof edge reaching 2 m over the airside.
  At night glass glows warm from inside and lamps light up.
  Building names are clean sans-serif capitals with open letter spacing (not the UI's monospace font, which Stand
  numbers keep): painted on the roof of a Terminal or Cargo Hub (dark grey, between two skylight bands, readable from
  above) and on the ground in front of the Tower and Support Buildings (pale), always running along the building and
  never upside down (on buildings facing east or west they read from the airside). Terminals and Cargo Hubs also
  carry a name sign on their airside roof edge: white capitals on a dark plate, lit at night.
  - **Terminal** ("Deck"): gate lounges behind glass at apron level, a light stone floor band, a hall about 20 m tall
    glazed with horizontal bars, stone end walls with tall slot windows, and one flat roof deck over everything on
    slender steel columns (a row along the airside and one along the landside, where the deck shelters a drop-off
    kerb). On the roof: three skylight bands (glowing at night), roof plant and TERMINAL; downlights in the deck's
    underside; a TERMINAL sign on short posts along the airside roof edge. Wings look the same and join it seamlessly.
  - **Cargo Hub:** a 15 m hall in silver ribbed cladding with a teal band, a dark 30 m high-bay warehouse at the back
    of long hubs, a three-storey glass office head at one end, roller doors on the airside (open ones lit orange at
    night) with yellow lintels and bollards under a canopy with sodium lights, skylights, roof plant and CARGO, and a
    CARGO sign on the airside roof edge.
  - **ATC Tower:** a white two-storey base with ribbon windows, a slim round white shaft with a lit stair slit, flared
    equipment floors with a lit window band, a 12-sided cab of outward-sloping green-tinted glass (a faint green glow
    at night), a roof disc with antennas and a radar dome, red obstruction lights, and TWR on the ground.
  - **Support Buildings**, each with its name on the ground in front (on the De-icing Pad, on the pad): Fire & Rescue
    Station (white with a red band, glazed bay doors lit white at night, a drill tower, two crash tenders on the
    forecourt facing out, a blue beacon on the first); Admin
    Office (four glass storeys behind stone fins); Airline Office (three glass storeys under a bronze crown); Ramp
    Agent Station (a low building with an orange roof edge and a vehicle shed with tugs and baggage carts); Fuel Farm
    (white tanks with a blue band in a bund wall, a pipe rack, a pump house and two lamp posts); De-icing Pad (blue-lined pad, two
    boom trucks on six wheels, glycol tanks).
  - Flood masts (28 m, matt galvanised grey, tapering) stand at the front corners of Terminals and Cargo Hubs, a little
    out on the apron side; where two buildings meet neither has a mast at the join (it would stand in the first Stand),
    so a joined frontage has masts only at its outer ends. Each head is a frame with a service
    platform and two rows of four floodlight housings tilted down towards the apron; at night their lenses glow and the
    first four masts light the apron round them (real lights, so aircraft and vehicles there are lit too).
- **Grass strips** look like mown grass, not paving: a lighter green strip with mowing bands across it, white
  boundary markers along both edges and a row at each threshold, small designators, no centre line and never lights
  (the Runway Surface upgrade leaves them grass, and its offer says so when the airport has one).
- **Runway lights follow the surface:** none on Grass and Asphalt; white edge and green threshold lights when Lit;
  approach lights added with ILS.
- **Day and night:** during the Live Day the light follows the clock (`clock.ts → daylight`): dark until 05:30, a warm
  sunrise to 07:30, full daylight until 18:30, low warm evening light to 20:00, dark from 21:00. The sun rises in the
  east at 06:00 about 5° high, peaks near 58° at 13:00 and sets in the west at 20:00. Golden hour follows the sun's
  height (strongest below about 12°, gone above about 34°, so roughly 06:00–08:00 and 18:00–20:00): the sunlight turns
  gold and stays strong, so shadows are long and crisp and the walls facing the sun glow, while the sky overhead stays
  blue (a cool fill in the shadows) and only the horizon turns gold. The haze in the distance is pale blue by day and a
  light peach at golden hour (never brown), slightly thinner then, and the picture is a little brighter then; at night it is dark blue. Midday has a little more
  contrast than the rest of the Day. At night the sun gives way to dim blue moonlight, and lights, lit windows and
  glass glow, and pools of warm light lie on the ground: a wide one under every flood mast, a softer one on every
  Stand and a row of small ones along each side of a building that meets paving. The pools are painted on the ground,
  not real lights (aircraft over them are not lit by them, and anything standing on them hides them); they fade in
  with the lit windows at dusk and out at dawn. Plan Mode and Build Mode are in daylight.
- **Aircraft** (`render/aircraftModels.ts`) are 3D models built from each type's real dimensions, with a painted
  livery: Caravan (high wing, nose propeller; the freighter with a belly pod), Q400 (high wing, two propellers,
  T-tail), A320 (rounded nose, sharklets), B737 (pointed nose, split-scimitar winglets), A350 (curled wingtips, dark
  cockpit mask), B777 (raked wingtips, very large engines, blade tail cone), B747-8F (upper-deck hump, four engines).
  Passenger aircraft have rows of cabin windows that light up at night; freighters have none. Liveries are five
  made-up airlines (one of two per passenger type, by the flight's airline; freighters all fly the cargo one), with
  titles, a tail emblem and coloured winglets. Large aircraft are drawn at about 70% of their real size, overhanging
  their 4-tile Stands a little. The gear is down below a third of the climb.
- **Aircraft lights:** red (left) and green (right) wingtip navigation lights and a white tail light at night whenever
  not parked; a flashing red beacon while moving; white strobes double-flashing on the Runway; a landing-light beam
  at night on the Runway and in the air.
- Aircraft in Holding are not drawn; they appear only in the flight strips.
- **Radar view** (option, on by default; `render/radar.ts`): at 4× and 8× a game hour passes in a second or two, too
  fast for 3D models to read, so aircraft on the move (landing, taxiing, holding short, taking off) are drawn as
  glowing discs instead, teal for arrivals, amber for departures and red for one standing still on the ground (stopped
  by an Incident or waiting in line), each trailing a fading line through where it was over the last 14 game minutes
  (a point a game minute), so the map shows where traffic flows and where it piles up. Parked aircraft (on a Stand
  or in a Holding Bay) keep their 3D models. The full 3D models come back below 4×, during a Highlight's slow-down
  and in replays.
- **Landings and takeoffs:** a landing comes in from 60 world units before the threshold, descending steadily
  to touchdown 2 tiles past it (the first eighth or so of the landing time), then brakes evenly to its exit. A takeoff
  accelerates from its hold point, lifts off after 80% of its takeoff run and climbs until it leaves 60 units past the
  Runway end. The aircraft really rises (up to 45 world units at the edge of the airfield), nose up when climbing,
  with its shadow on the ground below. A Rejected Takeoff speeds up and brakes smoothly to its exit without lifting off.
  Between the simulation's 15-second steps aircraft glide from where they were to where they are. Onto a Stand or
  Holding Bay an aircraft follows the lead-in: a smooth turn off the lane onto the centre line, then straight in, nose
  first. Leaving, it is pushed back straight out along the centre line, tail first, then turns onto the lane.
- **Quality:** the view starts at High (sharp on high-density screens, detailed shadows, edge smoothing, glow) and
  steps down by itself to Medium (normal resolution, coarser shadows, no glow) and then Low (lower resolution, no
  shadows) when frames stay below 45 per second for two seconds. Adding `?quality=high` (or `medium`, `low`) to the
  game's address fixes the level instead. Adding `?perf` shows a small box in the bottom-left corner (only then,
  never in normal play) for measuring the view, e.g. full screen or on a weak computer: frames per second and
  milliseconds per frame, the 1% low (the average of the slowest 1% of frames over the last five seconds, with the
  slowest single frame), the time the computer spent preparing each frame, the quality level, draw calls, meshes drawn
  and the size of the picture in pixels; it updates twice a second and hides while the view is covered (Plan Mode).
  To keep frames even, the light, sky and reflections change once per game minute (the sky's reflections only once its
  colours have moved noticeably, at most about three times a second), and the aircraft models of every type and
  livery, with one spare aircraft of each, are built while the menus or Plan Mode are open, so an aircraft's first
  appearance in a Day doesn't stutter. The airfield is prepared there too: whenever it is built or changed, every
  material is readied for drawing (with shadows, glow and instancing) and the scene is drawn once at night and once by
  day behind the cover, so the first seconds of the first Day don't freeze. If Start Day is pressed before that is
  done (just after loading the page), a "Preparing the airfield…" card shows until it is (at most 8 seconds). The
  first 1.5 seconds after the cover lifts don't count towards stepping the quality down.
- **Day report and Score Screen** open on a **Summary** tab and keep the full numbers on a **Details** tab. The Day
  report's Summary shows the Quota result with Movements against the Quota as a bar, then **the Day's chart**, then
  three tiles (Net today with the money now; Landed with how many diverted; Safety: Crashes and Incidents, or ✓), then
  **Where the Day went** in short: the three worst Bottlenecks as small cards (icon and title, minutes waited and
  Movements lost, the fix, and "▶ Watch hh:mm–hh:mm", which hides the report and plays the Replay), or "No
  Bottleneck". The Details tab lists every Bottleneck in full (with a bar against the worst one and what happened),
  then money, traffic, safety and the Run Seed. **The Day's chart** has one column per 15 minutes from 05:00 on a
  shared time axis (hours under it): Movements as teal bars above, aircraft-minutes waited below, stacked by cause in
  its colour (Stands amber, Runway blue, closed red, Taxiway yellow, Incident violet), Crashes ✖, Runway and Taxiway
  Incidents ⚠, Maydays M and Diversions ↗ (not those the Player chose) marked at their minute in a band between
  them, and red shading ("Runway blocked") over the times a Crash or Incident closed a Runway; the scale of each half is written
  outside the plot (above it for Movements, under the hours for waiting) so no bar covers it, and a legend sits under
  it naming every colour and mark. Pointing at a column shows its numbers (Movements, waiting by cause, most aircraft
  in Holding, what happened in it); clicking it replays that slice (from 2 minutes before, for 19 minutes, over the
  whole airport). Plan Mode's **Last Day** tab shows the very same report. The analysis behind it is saved with the
  Run for the last Day only; replays need the Day's recording, which lives as long as the page (after a reload the
  chart and Bottlenecks stay, without Watch buttons).
  Under both tabs the next Day
  with its Twists and the button to plan it. Details lists money (fees, the part Airline Contracts added, Upkeep, net), traffic (landed by Purpose,
  diversions by reason, parked overnight, busiest hour — left out on a Day without Movements), every Crash and Incident with its time, and the Run Seed. The
  Score Screen's Summary shows Score, Air Miles earned and Days survived (and, after a loss, how many Movements the last
  Day was short; for a Daily Challenge, its result line); its Details hold the Run totals and the last Day's details.

## Controls and accessibility

- **Keys in a Live Day:** Space pauses / resumes (to the speed before), 1–5 pick Live / 1× / 2× / 4× / 8×, and D / M
  answer the low-fuel decision (Divert / Mayday), V resets the camera. In a Replay: Space pauses / plays, Esc goes back
  to the Day report, V resets the camera. Build Mode: T S B R U L M D pick tools, 1–9 pick a variant tile, Enter
  confirms, Ctrl Z undoes, Esc frees the cursor; the arrow keys move the map, + and − zoom, F shows the whole map. Buttons name their keys; the Main Menu lists them.
- **Options everywhere:** the Main Menu has an Options tab; everywhere else a ⚙ Options button (key O) opens the
  same Options as a dialog: in the Plan Mode header (Overview, Build and Last Day tabs), the Live Day top bar, and the
  top right corner of the Day report, the Airline Contract pick and the Score Screen. A running Day pauses while it is
  open and resumes at its speed when it closes (Esc, Close or a click outside). Reset progress stays in the Main Menu.
- **Look** (Options): **Dark** ("night shift", the default: near-black green panels, teal, amber and red signals) or
  **Light** ("tower by day": pale grey consoles like a daylight ATC display, dark ink, deeper teal, amber, red and
  green). It changes every menu, panel, dialog and label over the map at once and is remembered; the 3D airfield keeps its own day and
  night light.
- **Finding an aircraft:** clicking a flight strip (Inbound, Holding or Ground) or an alert about an aircraft picks
  it: its strip is outlined in yellow (the rail opens and scrolls to it) and on the map it gets a gently pulsing yellow
  ring round it (steady with Reduce motion). Clicking it again drops it; it is dropped by itself when
  the aircraft leaves. Picking a Holding aircraft also makes it the target of Manual Divert and Priority Landing.
  Enter or Space on a focused strip or alert does the same.
- **First-time Tips** (`app/tips.ts → TIPS`; Option "Tips", on by default): the first time something happens, a
  card low in the middle of the screen explains in two or three sentences what it means and what helps. Tips exist
  for the first Plan Mode, Build tab, Live Day, Day report and Airline Contract pick, and for the first of each kind of
  Highlight moment (Go-Around, growing Holding stack, Stands full, Taxiway jam, Diversion, Crash, Runway Incident,
  Taxiway Incident, Mayday). Each Tip shows once, ever: the browser remembers the ones shown (apart from the Run and
  the Air Miles, so Reset progress keeps them). Several at once wait their turn, one card at a time. The card never
  pauses the Day; it stays until "Got it", and "No more tips" turns the Option off.
- **Never colour alone:** Stands and Holding Bays in the side panel say their state in words and a symbol (○ free,
  ◐ due with the arriving callsign, ● with the parked callsign); played Days on the Run Calendar carry ✓ or ✗;
  alerts start with what happened (CRASH, MAYDAY, …).
- **Text** is at least 11 px; both looks keep every text colour at 6:1 contrast or better on their panels.
- **Screen sizes:** below 1200 px wide the side panels narrow and the top bar wraps; below 900 px the map no longer
  fills the window and the Live Day stacks (map on top, flight strips and Tower panel below), Plan Mode becomes one column (its header wraps, with Start Day as a full-width button under it) and Build Mode puts its tools above
  the map.
- **Reduce motion** (Options; follows the system setting until changed): aircraft beacons glow steadily and strobes
  stay off instead of flashing.
- **Music** (Options): three lo-fi 8-bit loops of about a minute each, made live from notes rather than recordings
  (`audio/music.ts → SONGS`): "Tower at Night" (A minor, 72 BPM, 16 bars), "Gate Lounge" (D major, 84 BPM, 20 bars),
  "Red-eye" (E minor, 66 BPM, 16 bars). Each is a one-chord-per-bar progression with a soft square-wave chord pad, a
  triangle bass (root, fifth, root), noise drums (kick on 1 and 3, snare on 2 and 4, hats on the eighths), a
  square-wave melody written from the song's own seed (so it sounds the same every time; it rests for the first two
  bars and the last one), swung eighths, a low-pass filter and a faint vinyl crackle. The Player picks a song (it
  loops), Random (a different random song after each one ends; the default) or Off, and a volume (default 40%). Music
  starts with the first click or key press, and pauses while the tab is hidden unless the Day keeps running there.
- **Sound effects** (Options; `app/soundCues.ts` decides what a moment of the Live Day calls for, `audio/sfx.ts`
  plays it), made live from tones and noise, no recordings: a soft two-note coin tick per Movement (at most one per
  90 ms of real time, so 8× doesn't buzz), a short radio squelch when an aircraft is cleared to land or take off (at
  most one per 0.4 s), a two-note chime for an alert (Go-Around, Rejected Takeoff, Incident, Taxiway Incident, low
  fuel, Mayday, a Diversion the Player didn't choose), a low wavering alarm for a Crash, a rising four-note fanfare
  when the Daily Quota is reached and a three-note one for each Stretch goal. A fanfare or alarm replaces the tick
  that came with it. Volume 0–100% (default 60%; 0 is silent). **Spoken ATC** (Options, default on): the browser's
  speech voice reads a clearance now and then ("Lufthansa 347, runway zero nine, cleared to land." / "… cleared for
  takeoff.", the Runway said digit by digit with left/center/right) — only when nothing was read for 20 s — and
  every Go-Around ("KLM 4545, go around.") and Mayday ("…, Mayday acknowledged, you are number one."), 3 s after
  the last line at the earliest; never over another line. Sounds follow the Simulation only (not replays), start
  with the first click or key press, and stay silent while the tab is hidden. They never affect play.
- **Airport Name:** above New Run, a field holds a made-up name for the new airport, such as "Port Ashford Regional"
  (`airportNames.ts`): a place built from a start and an end ("Ash" + "ford", never doubling a letter where they
  meet), in a quarter of cases with a word in front (Port, Lake, Fort, …), then Airport, International, Regional or
  Airfield. The Player keeps it, rolls another (↻ Roll) or types their own (at most 32 characters; spaces are tidied,
  and an empty field keeps the suggestion). Enter in the field starts the Run. The name stays with the Run (and its
  save) and is shown in the Plan Mode header, the Live Day top bar and on the Score Screen. It changes no rules and is
  not drawn from the Run Seed, so typing a seed replays the same Run under any name.
- **Unlockables & Boosts:** items that need more Air Miles are dimmed with their price in red; one line above the lists
  says how many Air Miles the Player has. The Main Menu's Play tab also shows the career (Runs played, Air Miles,
  Unlockables and Boost levels owned, the cheapest next item) and the controls.
