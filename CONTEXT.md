# Airport Auto Battler

A browser roguelite where the Player designs and grows an airport through repeated Day cycles until it misses a Daily Quota.

## Language

### Structure of play

**Run**:
One full attempt, from a fresh Starting Airport until a Daily Quota is missed (or the Player stops after winning four Weeks), followed by the Score Screen and a fresh start.
_Avoid_: Game, campaign, round

**Airport Name**:
The name the Player gives the airport when a Run starts; a random one is suggested and can be kept, rolled again or typed over. Shown in Plan Mode, the Live Day and on the Score Screen; flavour only.
_Avoid_: Run name, title

**Day**:
One cycle within a Run from 05:00 to 24:00, with traffic ramping up through the day and dying down toward the Curfew.
_Avoid_: Run, shift, level

**Curfew**:
The night closure: no flights before 06:00, no new arrivals entering Holding after 22:00, and every aircraft still airborne at 24:00 is Diverted.
_Avoid_: Night ban, no-fly time

**Week**:
Seven consecutive Days, Monday to Sunday, with traffic ramping up across the Week.
_Avoid_: Stage, chapter

**Rush Day**:
The Saturday of each Week, with about twice the traffic of a normal weekday.
_Avoid_: Peak day, busy day

**Boss Day**:
The Sunday of each Week; the hardest Day of that Week.
_Avoid_: Boss battle, final day

**Daily Quota**:
The minimum number of Movements the airport must handle in a Day, set as a share of that Day's Demand and shown in the Run Calendar. Missing it once loses the Run.
_Avoid_: Target, goal, minimum

**Quota Pledge**:
A Daily Quota the Player sets above the normal one before a weekday; met, it earns Boss Relief; missed (with the normal Quota met), it costs Money and the Week's Boss Relief, and the Run goes on.
_Avoid_: Bet, wager, custom quota

**Boss Relief**:
Movements taken off a Week's Boss Day Quota, earned by Quota Pledges met during that Week (capped); lost when a pledge is missed.
_Avoid_: Discount, quota reduction

**Stretch goal**:
One of up to three optional targets above a Day's Daily Quota (Bronze, Silver, Gold); each reached adds Score, never Money, and missing them costs nothing.
_Avoid_: Bonus quota, medal target

**Movement**:
One landing or one takeoff; the unit the Daily Quota counts.
_Avoid_: Flight handled, operation

**Schedule**:
The flights that actually come on a Day: the Day's Demand minus aircraft the airport can't handle, and capped per Size Class by how many fitting Stands the airport has (one Large Stand can't attract a flood of Large aircraft). In Week 1 flights with no fitting Stand, and on the first three Days flights whose Stands are full, are swapped for Small aircraft; otherwise they simply don't come, so an under-built airport earns less and struggles to reach the Daily Quota. The Player cannot change it.
_Avoid_: Timetable, traffic plan

**Demand**:
All the flights the difficulty curve wants to send on a Day, before the Schedule removes those the airport can't handle. It grows every Day and peaks on Rush and Boss Days.
_Avoid_: Traffic, full schedule

**Traffic Mix**:
The share of Small, Medium and Large aircraft the difficulty curve asks for on a Day; it shifts toward larger aircraft each Week.
_Avoid_: Plane mix, size distribution

**Run Calendar**:
The overview of all four Weeks of a Run. The current Week is open, showing each Day's Forecast and its Boss Twist from the first Monday so the Player can plan ahead; later Weeks are greyed out.
_Avoid_: Week overview, timeline, map

**Forecast**:
The rough summary of the next Day's Schedule shown in Plan Mode (flight count, size mix, peak hours, Boss Twist).
_Avoid_: Preview, timetable

**Money Warning**:
A Plan Mode notice of something that will lose fees (or the Run) on the next Day: an unreachable Quota, flights turned away for want of a Runway or Stands, evening arrivals diverting without lights; it says roughly how much and how to fix it.
_Avoid_: Alert (that is a Live Day event), suggestion

**Twist**:
An announced modifier on a Day, always shown in the Forecast. Weekdays have a small chance of a Severity-1 Twist.
_Avoid_: Event, mutator, emergency, condition

**Boss Twist**:
The Twist that every Boss Day has, on top of peak traffic. Each Boss Twist belongs to a Twist Family and has a Severity matching the Week (e.g. Weather: Windy in Week 1, Heavy Rain/Crosswind in Week 2, Storm in Week 3, Thunderstorm in Week 4).
_Avoid_: Event, mutator, emergency

**Twist Family**:
A group of Boss Twists that share one theme and scale in Severity. Families: Weather, Infrastructure (Taxiway works up to power outage), Traffic Surge (extra flights up to surprise rush hour).
_Avoid_: Twist category, twist type

**Severity**:
The intensity level (1–4) of a Boss Twist, matching the Week it can appear in.
_Avoid_: Difficulty, tier

**Wind Shift**:
A Twist moment when the wind turns round, so every Runway has to change its Active Direction.
_Avoid_: Runway change, wind change

**Active Direction**:
Which way a Runway is used: aircraft land and take off into the wind (e.g. 09 or 27). The ATC Tower turns a Runway round only when the tailwind gets too strong, with a short changeover in which the Runway takes no new Movements.
_Avoid_: Runway heading, orientation

**Runway Exit**:
A Taxiway connector where landing aircraft leave the Runway. Each aircraft takes the first Exit its Size Class can reach after its landing roll; smaller aircraft can use Exits part-way along.
_Avoid_: Turn-off, high-speed exit

**Intersection Departure**:
A takeoff that lines up at a connector part-way along the Runway instead of at its end; allowed when the aircraft still has its takeoff run of Runway ahead, and taken when it is the shorter taxi.
_Avoid_: Short takeoff, mid-runway departure

**Runway End Zone**:
The strip past each end of a Runway, as wide as the Runway, where nothing may be built (the approach and departure path): 4 tiles deep for a Grass strip, 8 for a Medium Runway, 12 for a Long one.
_Avoid_: Clearway, safety area, RESA

**Endless Mode**:
Optional continuation of a Run after it has been won by surviving four Weeks; played for score until the Run is lost. Traffic keeps rising and Boss Days stack multiple Severity-4 Boss Twists.
_Avoid_: Free play, overtime

**Plan Mode**:
The pause between Days where the Player builds, upgrades and spends money.
_Avoid_: Build phase, shop, downtime

**Live Day**:
The short real-time playthrough of a Day, during which only limited Emergency Actions are possible.
_Avoid_: Simulation, battle

**Emergency Action**:
A Player intervention available during a Live Day, each on its own cooldown. Building is not an Emergency Action.
_Avoid_: Ability, power, skill

**Rush Turnaround**:
Emergency Action that shortens one aircraft's Turnaround; requires a Ramp Agent Station.
_Avoid_: Speed up, quick turn

**Manual Divert**:
Emergency Action that sends one Holding aircraft away before its Fuel Reserve runs out; requires an Admin Office.
_Avoid_: Divert button, reroute

**Priority Landing**:
Emergency Action that moves one Holding aircraft to the front of the landing queue; requires an Airline Office.
_Avoid_: Fast-track, skip queue

**Fire & Rescue Station**:
An Unlockable building, placed in Build Mode and upgraded in Plan Mode (levels 1–5), that shortens how long Crashes and Incidents block Runways and Taxiways.
_Avoid_: Fire station, crash crew, first responders

**Support Building**:
A small building whose only job is to enable an Emergency Action (Ramp Agent Station, Admin Office, Airline Office). Improving the actions themselves (e.g. shorter cooldowns) is a Boost.
_Avoid_: Utility building, facility

**Emergency Alert**:
An automatic pause triggered when a Crash from an error is about to happen, giving the Player one chance to intervene for a second roll. Radar level 3 covers ATC Errors, level 4 adds Pilot Errors. It does not guarantee prevention, and some Crashes give no Alert at all.
_Avoid_: Warning, slow-mo, save

**Fuel Alert**:
The pause when a Holding aircraft's Fuel Reserve runs low (always, whatever the Radar or pop-up setting): the Player must choose to divert it or to declare a Mayday.
_Avoid_: Fuel warning, low-fuel pause

**Mayday**:
A declared fuel emergency: the aircraft lands next, every Runway stops for it until it is down, and if its landing goes wrong it Crashes, having no fuel to go around. It may land with no Stand free and then waits by its exit, standing aside so other aircraft pass it.
_Avoid_: Emergency landing, priority

**ATC Tower**:
The building that automatically routes every aircraft (Runway, taxi route, Stand). Its Tower Modules decide how many aircraft it can handle and how often it makes mistakes.
_Avoid_: Tower, controller, air traffic control

**Tower Module**:
An upgradeable part of the ATC Tower covering one area: Radar (airborne capacity), Ground Radar (fewer Taxiway Incidents, smoother taxi routing), Weather Station (handling storms), Controller Training (lower base ATC Error chance).
_Avoid_: Tower level, tower upgrade

**Runway Separation**:
The minimum time a landing or takeoff occupies a Runway before the next Movement can use it. Upgrading Radar and Controller Training shortens it, raising each Runway's throughput.
_Avoid_: Spacing, interval, slot time

**Routing Rule**:
A Player-set constraint the ATC Tower would follow (e.g. "Runway 2 is cargo only"). Not in the game: an unlikely later idea (see `docs/later-ideas.md`).
_Avoid_: Policy, setting

**Fix-it**:
The button on a Bottleneck that takes the Player to its fix: Build Mode with a ghost of the missing Stand in the best free spot, Build Mode's Taxiway tool for a jam, or the Plan Mode upgrades that help, outlined.
_Avoid_: Auto-fix, quick fix

**Bottleneck**:
What held the airport back on a Day, worked out from where aircraft waited and why: a kind of Stand full, a Runway at capacity, a Runway closed, Taxiway jams or Taxiway Incidents (and evening arrivals turned away for want of a Lit Runway). The Day report lists them worst first under "Where the Day went", each with the time aircraft lost, the Movements it cost, a fix (with a Fix-it button that leads to it) and a Replay of its worst stretch.
_Avoid_: Problem, weak spot, damage meter

**Highlight**:
A moment of a fast Live Day worth seeing (a Crash or Incident, a Taxiway jam, aircraft waiting for full Stands, a growing Holding stack): the Day slows down for a couple of seconds and the camera looks at it, with a caption. An Option, on by default.
_Avoid_: Slow-mo, cutscene, Alert (that pauses and asks the Player)

**Tip**:
A short card that explains something the first time it happens (the first Plan Mode, the first Go-Around, the first Taxiway jam…) and what helps; each shows once, ever, and never pauses the Day. An Option, on by default.
_Avoid_: Tutorial, hint, Highlight (that slows the Day and moves the camera)

**Replay**:
A stretch of the Day just played, shown again exactly as it happened (the Day is deterministic), slowly and with the camera on the spot; started from the Day report.
_Avoid_: Rewind, recording, Undo

**Airline Contract**:
A reward picked after winning a Week's Boss Day (one of three, or skipped for money; three new ones can be bought by a Reroll, dearer each time and each Week): for the rest of the Run it changes which flights come (more Cargo, more Large aircraft…) and pays a bonus, mostly higher fees; a Trade-off Contract also has a catch, a Growth Contract raises Demand and the Daily Quota.
_Avoid_: Deal, perk, card

**Land Plot**:
A purchasable square of 16 × 16 grid tiles bordering owned land; the Run starts with 3 × 2 of them and more are bought in Build Mode.
_Avoid_: Land, area, zone, expansion

### Meta-progression

**Air Miles**:
The meta-currency awarded at the end of a Run. Spent in the Main Menu on Unlockables and Boosts.
_Avoid_: Meta-currency, points, gems

**Unlockable**:
A building or feature bought once with Air Miles that is available in every later Run (e.g. Support Buildings, Fire & Rescue Station, Tower Modules level 4–5). What the airport needs to run and grow (Runways, Taxiways, Stands, Holding Bays, Terminals, Cargo Hubs and their wings, every Runway Surface) is never locked. Boosts for a locked building stay locked until it is unlocked.
_Avoid_: Milestone, unlock, achievement

**Boost**:
A permanent bonus bought with Air Miles in levels, applied from the next Run: stat Boosts (e.g. higher fees, lower Upkeep, faster Turnaround) and starting Boosts (e.g. Starting Money, a starting Holding Bay, better starting Radar).
_Avoid_: Upgrade (that is a Plan Mode purchase), perk, buff, Starting Perk

**Daily Challenge**:
A Run on the day's shared seed (made from the date, so the same for everyone that day), started without Unlockables or Boosts; the best Score per date is kept, and its Score Screen offers a result line to share.
_Avoid_: Daily run, daily seed, challenge mode

**Main Menu**:
The screen the game opens on and returns to after a Run: Continue (when a Run is saved), New Run, the Daily Challenge, the career summary and controls, Unlockables & Boosts, Options, About (with How to play).
_Avoid_: Title screen, home

**Money**:
The in-Run currency earned from fees and spent in Plan Mode; it does not survive the Run.
_Avoid_: Cash, credits, gold

### Aircraft

**Aircraft Type**:
A real-world aircraft model (e.g. Cessna 208, A320, B747-8F), each belonging to one Size Class and one Purpose.
_Avoid_: Plane type, model, archetype

**Size Class**:
Small, Medium or Large; determines which runways and stands an Aircraft Type can use.
_Avoid_: Category, weight class

**Purpose**:
Passenger or Cargo; determines whether a flight needs a Terminal or a Cargo Hub.
_Avoid_: Role, flight type

### Airfield

**Runway**:
A strip where aircraft take off and land, defined by a Runway Length and a Runway Surface.
_Avoid_: Strip, lane

**Crosswind**:
Wind blowing across a Runway rather than along it; raises Go-Around and Pilot Error chances, so Runways in both orientations (horizontal and vertical) pay off.
_Avoid_: Side wind

**Runway Designator**:
The name of a Runway end as seen on approach: 09/27 for horizontal and 18/36 for vertical Runways, plus L / C / R for parallels (two L R, three L C R; from four on, each further group of up to three takes the next number). The letter swaps at the other end (09L is 27R).
_Avoid_: Runway number, R1/R2

**Runway Length**:
Short, Medium or Long; a Runway serves its matching Size Class and every smaller one. Only Grass strips are Short; paved Runways are Medium or Long.
_Avoid_: Runway size, runway class

**Runway Surface**:
The upgrade tier of the airport's Runways: Grass (Small only, daylight only), Asphalt (daylight, clear weather), Lit (adds night operations), ILS (adds bad-weather landings and lowers pilot-error chance). Bought once for the whole airport; new Runways get it too, except Grass strips.
_Avoid_: Runway type, runway level

**Taxiway**:
Tiles connecting Runways to Stands, along which aircraft move on the ground. There is one width, which fits every Size Class.
_Avoid_: Road, path

**Move**:
Relocating an existing building in Plan Mode's Build view; free of charge in v1.
_Avoid_: Relocate, drag

**Terminal**:
The building serving Passenger flights; its Stands work fastest attached to it.
_Avoid_: Gate building, concourse

**Cargo Hub**:
The building serving Cargo flights; its Stands work fastest attached to it.
_Avoid_: Cargo ramp, cargo terminal, warehouse

**Building Size**:
Small, Medium or Large tier of a Terminal or Cargo Hub; larger means more and bigger attached Stands and faster Turnaround.
_Avoid_: Building level, tier

**Stand**:
A parking spot sized Small, Medium or Large where one aircraft stays for its Turnaround. Aircraft are not given a Stand when they land: each landed aircraft takes the next free Stand that fits, in landing order.
_Avoid_: Gate, parking spot, slot

**Holding Bay**:
A buildable waiting spot (Small, Medium or Large) next to a Taxiway, where a landed aircraft waits until a fitting Stand frees up. If no Holding Bay is free either, the aircraft stays in Holding. Holding Bays are numbered B1, B2, B3…
_Avoid_: Penalty box, waiting apron, parking

**Attached Stand**:
A Stand touching its Terminal or Cargo Hub along at least one full tile, on any side: full-speed Turnaround, and it moves with the building. A Stand anywhere else works too, but turns aircraft round 15% slower per tile of gap to the nearest building of its kind, at most twice as slow; Build Mode marks such Stands in amber with how much slower they are.
_Avoid_: Contact Stand, Remote Stand (one kind of Stand now), gate, jet bridge

**Turnaround**:
The time an aircraft spends on a Stand unloading and loading before it can leave.
_Avoid_: Boarding, dwell time

### Economy

**Arrival Fee**:
Money earned when an aircraft finishes unloading passengers or cargo on its Stand; amount depends on Aircraft Type.
_Avoid_: Landing fee, income

**Departure Fee**:
Money earned when an aircraft takes off; amount depends on Aircraft Type.
_Avoid_: Takeoff fee, handling fee

**Upkeep**:
The daily running cost of every building and Runway, paid at the end of each Day.
_Avoid_: Maintenance, running costs, expenses

**Debt**:
A negative money balance; allowed, but nothing can be built or upgraded while in Debt.
_Avoid_: Bankruptcy, overdraft

**Demolish**:
Removing a building or Runway in Plan Mode; it refunds what building the same thing again would cost and removes its Upkeep.
_Avoid_: Sell, delete

### Safety

**Crash**:
A catastrophic event (fuel exhaustion while Holding, mid-air collision, crash on a Runway) that destroys an aircraft and blocks the Runway until cleared (about an hour, longer for larger aircraft). It costs no money: the lost fees and the closed Runway are the penalty.
_Avoid_: Accident, failure

**Airport Closed**:
The state when no Runway is usable for any reason (Crash, Twist, darkness). No Movements happen. The same protection applies per aircraft: a Holding aircraft that reaches minimum fuel while no Runway that fits it is usable is Diverted instead of Crashing.
_Avoid_: Shutdown, lockdown

**Incident**:
A non-fatal mishap (e.g. ground collision on a Taxiway, runway overrun) that blocks tiles for a while, longer for larger aircraft; it costs no money. On a Taxiway it closes the Taxiway round the stopped aircraft: others detour round it or wait in line until it is cleared.
_Avoid_: Minor crash, mishap

**Holding**:
Circling in the air near the airport while waiting to land (no Runway free, or neither a Stand nor a Holding Bay free).
_Avoid_: Queue, circling, waiting

**Fuel Reserve**:
The countdown an arriving aircraft has while Holding, different for each flight (larger aircraft on longer trips tend to have more); when it runs low the game stops for a Fuel Alert (divert or Mayday), and at zero it Crashes (or is Diverted if the Airport is Closed).
_Avoid_: Fuel, timer

**Diversion**:
An aircraft leaving for another airport instead of landing: at dusk when no Lit/ILS Runway fits it, at the Curfew, at minimum fuel while the Airport is Closed or no Runway that fits it is usable, or by Manual Divert. Its fees and Movements are lost.
_Avoid_: Reroute, cancellation

**ATC Error**:
A mistake by the ATC Tower at a risky moment (landing, takeoff, Runway crossing); its chance falls as the Tower is upgraded.
_Avoid_: Controller mistake

**Pilot Error**:
A mistake by an aircraft's crew at a risky moment; its chance falls with better Runway Surfaces (e.g. ILS).
_Avoid_: Human error

**Go-Around**:
An aborted landing after which the aircraft returns to Holding; the most common, harmless result of an error.
_Avoid_: Missed approach, abort

**Rejected Takeoff**:
A takeoff abandoned on the roll: the aircraft brakes to a stop, leaves the Runway at the next Exit and taxis back to line up again.
_Avoid_: Aborted takeoff, RTO

**Story**:
The one line saying what went wrong in a Go-Around, Rejected Takeoff, Incident or Crash (a bird strike, a tug broken down on the Taxiway); flavour only, it never changes the outcome.
_Avoid_: Cause, reason

**Risk Meter**:
The visible indicator of how likely errors currently are, so Crashes never feel random.
_Avoid_: Danger level, threat

### People

**Starting Airport**:
The layout every Run begins with. In v1 there is one: Medium Asphalt Runway, small Terminal with two Small and one Medium Stand, small Cargo Hub with one Medium and one Small Stand, a Small and a Medium Holding Bay, and an ATC Tower.
_Avoid_: Difficulty, map, scenario

**Music**:
Background loops (Options: a song, Random or off, and a volume); never affects play.
_Avoid_: Soundtrack, BGM

**Spoken ATC**:
The Tower's voice: the browser reads some clearances and every Go-Around and Mayday aloud, by callsign (Options); flavour only, like the sound effects.
_Avoid_: Voice-over, radio chatter

**Player**:
The person playing; designs and manages the airport.
_Avoid_: User

**Score Screen**:
The end-of-Run view, marked won or lost: Score, Air Miles awarded and Days survived up front, with the Run's totals and the last Day's report under Details. "Finish Run" leads to the Main Menu; a won Run can continue into Endless Mode instead.
_Avoid_: Game over screen, results page

**Score**:
The result of a Run, combining Days survived, Movements handled, total Money earned and Stretch goals reached; Air Miles are derived from it.
_Avoid_: Points, rating
