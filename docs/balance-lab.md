# Balance lab

How we check that the game is fair and tune its numbers. The game logic (`src/sim/`) is pure and seeded, so the lab
plays whole Runs headless, thousands at a time, with **scripted players**, under **tuning overrides**, and reports how
often each player wins, when and why Runs are lost, and where the money went.

## Running it

- Locally: `npm ci`, then `node scripts/balance.mjs [experiment ...|all] --seeds 30 [--workers N]`. It compiles
  `src/sim` into `.balance/` and writes `balance-report/index.html` (tables and charts), `summary.md` and
  `results.json` (every Run, Day by Day). Workers default to half the CPU cores locally (all of them on CI); a bad
  flag or an unknown experiment stops it at once, and if any Run fails no report is written (win rates over fewer
  seeds would mislead).
- On GitHub: Actions → **Balance lab** → Run workflow (pick branch, experiments, seeds: 1 to 500; an experiment
  named twice plays once). The summary shows on the run
  page; the full report is the `balance-report` artifact.
- A small **balance gate** runs with the normal tests (`src/sim/lab/lab.test.ts`): an idle player must survive at
  least two Days and lose by Day 10 (the start of Week 2).

## Scripted players (`src/sim/lab/players.ts`)

They play Plan Mode; the Live Day plays itself, as for a Player who uses no Emergency Actions. Low fuel: a Mayday when
no other Mayday is waiting, otherwise Divert. Building goes through the game's own build rules (`placer.ts`): a Stand
where one fits, else a new **pier** (a whole Terminal or Cargo Hub, a Taxiway lane in front, a connector to the
network, Land bought as needed), a longer Runway, a **parallel second Runway** below the first (with its Taxiway and a
loop round the old Runway's end), Holding Bays.

| Player | Policy |
|---|---|
| `idle` | builds and buys nothing |
| `reactive` | fixes tomorrow's Money Warnings when it can afford to; Radar 2 with spare money |
| `planner` | the expert reference: Lit from the third Day, then Stands for every flight that would be turned away in the next 3 Days and on the Week's Boss Day (attached, on a wing, within 2 tiles, else a new pier; saving up when a pier is needed), Long Runway for Large aircraft, another parallel Runway as soon as the coming Week's busiest Day needs more than ~130 Movements per Runway (then Stands only for the next 2 Days, and saving up for the Runway first; a Grass strip if a paved one can't be built), Radar 3 + Controller Training 3, ILS before an ILS-only storm, two Holding Bays of each size in use, then the rest. It only builds Stands and Bays aircraft can reach (Build Mode allows planning ahead) |
| `planner-no-…` | the planner leaving something out (`lit`, `tower`, `secondRunway`, `holdingBays`, `ils`), to measure its value |
| `random` | on half the Days, one random affordable thing |

**Airline Contracts:** every player answers a Contract offer the same way, set per variant (default `best`):
`ignore` (as before Contracts existed: no Contract, no money), `skip` (+$10,000), `first` (sign the first one) or
`best` (sign whichever earns the most over the next Week at the airport as it is, counting one-off money and half a
plot's price for a free Land Plot, against skipping).

## Experiments (`src/sim/lab/experiments.ts`)

Each plays its players in every variant over the same seeds. A variant is a set of overrides of the tuning tables
(`BUILD_COSTS`, `PRICES`, `UPKEEP`, `SCHEDULE_RULES`, `SAFETY`, `ATC`, `TIMINGS`, `AIRCRAFT_TYPES`, `SCORE`), by path,
e.g. `"BUILD_COSTS.stand.medium": 20000`, and the meta-progression to start with (none, or everything bought).
Current set: `baseline`, `meta`, `meta-split`, `growth`, `upgrade-value`, `stand-prices`, `land-price`, `boss-quota`,
`taxi-incidents`, `traffic-growth`, `contracts`. Add one by adding an entry.

## Targets (no meta-progression unless said)

Tightened 30 Nov 2026 (playtest: a human beat the game easily without any meta-progression, so the curve should be
steeper for the scripted players too).

| Player | Target |
|---|---|
| idle | always loses, between Day 3 and Day 10 (the gate in the tests) |
| random | always loses, in Week 1 or 2 |
| reactive | loses at the latest on the Week 3 Boss Day; wins under 10% |
| planner (expert) | wins about 50–70%; reaches the Week 4 Boss Day in most Runs |
| planner with all Unlockables and Boosts | wins 80% or more |

## Findings so far (20 Nov 2026: all experiments, 30 seeds each, 1,230 Runs in 29 minutes on GitHub)

| Player | Win rate (95% CI) | Median Days survived | Lost most on |
|---|---|---|---|
| idle | 0% | 5 | W1 Sat |
| random | 0% | 6 | W1 Sat |
| reactive | 0% (0–11%) | 19 | W3 Sat |
| planner | 3% (1–17%) | 13 | W2 Sun |
| planner, all Unlockables & Boosts | 47% (30–64%) | 27 | W4 Sun |

- **The scripted players are still weaker than a good human** (you reached the last Boss Day). Read the planner as a
  floor, not the expert target, until it plays better (see next steps).
- **The Week 2 Boss Day is a wall for one Runway.** Almost every loss is "holding": on the busiest Days a single
  Runway can't land everyone before fuel runs out. The planner never gets its second Runway built: the planner without
  it does just as well, because a parallel Runway needs ~4 more Land Plots and Land costs 24k × n (the 3rd–6th plot
  72k–144k each), about 600k with its Taxiways.
- **Land price matters most:** plots at 12k × n lift the planner from 3% to 13%; 36k × n drops it to 0%. Stands −25%
  also gives 13%; a Boss Quota of 85% gives 10%.
- **Meta-progression is strong:** all Unlockables and Boosts take the planner from 3% to 47%. Fire & Rescue, Remote
  Stands and Starting Money are likely the big ones (the next experiment should split them).
- **Taxiway Incident rate barely matters** any more since queues no longer roll them; traffic growth +25/Week ends
  every Run in Week 2.
- **Mayday pile-ups:** answering every low-fuel aircraft with a Mayday (as the plain auto-play did) stops every
  Runway again and again and turns a busy Day into a crash chain. The lab's player diverts while another Mayday waits.
- **Taxiway Incident spiral:** queues of waiting aircraft used to roll Taxiway Incidents too (62 on one Rush Day);
  now only aircraft on the move do.

### Second run (21 Nov 2026, Land now flat 20k, 30 seeds)

- Flat Land alone doesn't move the planner (3%; 16k flat 7%): its money goes to **piers** first. Each new pier is a
  whole Terminal (60k) or Cargo Hub plus ~40k of Taxiway, because the Starting Airport has room for only 3 more
  Contact Stands. It reaches its second Runway (≈ 280k with flat Land) only in Week 3.
- **What each item adds on its own** (planner, from 3%): Remote Stands **23%** (cheap Stands without a pier), Higher
  fees ×3 17%, Cheaper Taxiways ×3 17%, Starting Holding Bay 13%, Better starting Radar 13%, Starting Money ×3 10%,
  Cheaper Land ×3 10%. Support Buildings, Fire & Rescue and Tower 4–5 show nothing because the planner doesn't
  build or use them yet (a gap in the bot, not proof they're worthless).
- So the cost of **adding Stands** is the real wall, more than Land: Remote Stands at 300 Air Miles are by far the
  best buy, and a first Run without them gets stuck.

### Third run (21 Nov 2026: room to grow, free wings, Remote Stands 75% / 2×, flat Land; 30 seeds)

| Player | Win rate (95% CI) | Median Days survived | Lost most on |
|---|---|---|---|
| idle | 0% | 5 | W1 Sat |
| reactive | 0% (0–11%) | 17 | W3 Sat |
| planner | **13% (5–30%)** | **27** | W4 Sun |
| planner + Remote Stands | 17% (7–34%) | 20 | W3 Sun |
| planner, all Unlockables & Boosts | 23% (12–41%) | 27 | W4 Sun |

- Growing the buildings with wings carries the planner to the last Boss Day: median from Day 13 to Day 27, wins 3% → 13%.
- Remote Stands no longer decide Runs (+4 points, within the noise; at the old 50% / 1.5× the same).
- Meta-progression now lifts the planner by about 10 points instead of 44: no single buy is a must-have.
- Still below the targets (planner 70–80%): most losses are "holding" on the last Boss Days. Next: a smarter planner
  (second Runway timing, Holding Bays, using Support Buildings) before judging the late-game difficulty.

## Airline Contracts (23 Nov 2026: `contracts` and `baseline`, 30 seeds)

| Player | No Contracts | Always skip (+$10,000) | First offered | Best fit | Best fit, all Contracts unlocked |
|---|---|---|---|---|---|
| planner | 7% (2–21%), median Day 13 | 10% | 10% | **20% (10–37%), median Day 27** | 20% |
| reactive | 0%, median Day 13 | 0% | 0% (median Day 19) | 0% | 0% |

- **Picking well is worth about +13 points** for the planner (7% → 20%), a little over the +5–10 target, but within
  the noise of 30 seeds (the two intervals overlap). Signing just the first one offered, or skipping, adds 3 points.
  The best-fit pick also moves the planner's typical loss from the Week 2 Boss Day to the Week 4 Boss Day.
- Unlocking Trade-off and Growth Contracts adds nothing on top for these players.
- The reactive player can't use them: it still loses on the Week 2 Boss Day ("holding"), with or without.
- With Contracts answered by best fit (the lab's default now), the baseline planner wins 20%.

## Fourth run (30 Nov 2026: smarter planner, one kind of Stand, free building, deeper Runway end zones; 10 seeds)

| Player | Win rate (95% CI) | Median Days | Lost most on |
|---|---|---|---|
| idle | 0% | 6 (lost Day 4–9) | W1 Sat |
| random | 0% | 6 (lost Day 5–12) | W1 Sat |
| reactive | 0% | 19 (lost Day 13–26) | W2 Sun |
| planner (before) | 20% (6–51%) | 27 | W4 Sun |
| planner (smarter) | **40% (17–69%)** | 27 | W4 Sun |

- What the old planner did wrong: it saved up for piers and rarely reached its second Runway (once in 10 Runs), never
  built a third, kept one Holding Bay per size and finished Runs with 1.5–2 million unspent. The new one buys Lit early,
  saves for a second Runway as soon as the coming Week needs it (built around Day 16 in every Run), builds a third
  below it from Week 4, and keeps two Holding Bays per size.
- Losses now: "holding" on the Week 4 Boss Day (389 Movements needed: even three Runways are tight) and "darkness" on
  a Power outage Boss Day (no lights: evening arrivals divert, and 90% of Demand can't be reached by daylight alone).
- Within the new targets: idle, random and reactive. Below them: the planner (40% against 50–70%), so it still plays
  weaker than a human; the next step is more planner skill (Support Buildings, spending its surplus), not an easier
  game.
- The lab's builder had to change with the game: it now keeps its Runway loop outside the deeper end zones, and only
  places Stands and Holding Bays aircraft can reach.

## Quota Pledge (7 Dec 2026: exploration, not in the game; `pledge` and `pledge-rate`, 10 seeds)

The idea: before a weekday the Player sets the Day's Quota themselves, from 50% to 100% of every Movement the Day's
Demand wants (the normal Quota is 75%). Each pledged Movement above the normal Quota pays Money at 24:00 ($250 to
start); each one below costs $250. Missing the pledge loses the Run; the Boss Day keeps its fixed Quota; Stretch goals
stay where they are. (`src/sim/pledge.ts` on the `quota-pledge` branch.)

How the scripted players pledge: never; always the lowest; `trend` = k × the most Movements the Schedule allows today
× the worst share of that they reached on the last 3 Days (what a Player could judge from recent Days); `real Day` =
k × the Movements the Day will really bring (the sim is deterministic, so this is the safe upper bound).

| Player | Pledge | Win rate | Median Days | Main loss cause | Pledge Money / Run |
|---|---|---|---|---|---|
| planner | never | 40% (17–69%) | 27 | holding (4) | 0 |
| planner | lowest | 40% | 27 | holding (5) | −175k |
| planner | 85% of the trend | 40% | 27 | holding (4) | +94k |
| planner | 95% of the trend | **10%** | 15 | **pledge (8)** | +85k |
| planner | the trend | **0%** | 5 | **pledge (10)** | +28k |
| planner | 95% of the real Day | 40% | 27 | holding (4) | +193k |
| planner | the real Day | 40% | 27 | holding (4) | +241k |
| reactive | never | 0% | 19 | holding (10) | 0 |
| reactive | 85% of the trend | 0% | 19 | holding (6) | +31k |
| reactive | 95% of the trend | 0% | 12 | pledge (10) | +39k |

Money per pledged Movement (planner): the real Day at $250 / $1,000 / $3,000 earns 241k / 1.1M / 3.3M over a Run and
wins 40% / 30% / 40%; 85% of the trend earns 94k / 411k / 1.4M and wins 40% every time.

- **Extra Money doesn't buy wins (for this player).** Even 3.3M more changes nothing: the planner still loses on the
  Week 4 Boss Day ("holding"), and spends only ~170k of it (1.46M → 1.63M). Its losses are Runway throughput on Boss
  Days, which its build logic doesn't turn Money into. A human might use the Money better (a third Runway earlier).
- **The cliff is narrow.** Pledging 85% of what recent Days suggest is safe; 95% loses 8 of 10 Runs (mostly on a
  Saturday, the busier Day before the Boss Day), 100% loses every Run in Week 1. A Day's result varies a lot more than
  its forecast shows, so a Player pledging by feel will lose Runs to it.
- **Pledging lower is useless for survival:** the Runs are lost on Boss Days, where the Quota is fixed. It only costs
  Money (−175k).
- So as tuned, the Pledge is a pure gamble: it adds a way to lose without making the late game easier. To make it worth
  it, the Player needs a trustworthy forecast to pledge against, and the reward has to buy something that matters
  (Boss-Day capacity, or Score/Air Miles).

### Second round (7 Dec 2026: missed pledges, rewards, forecasts; 10 seeds)

New in the sim: a softer mode for missed pledges (the Run goes on, $500 per Movement short; only missing the normal
Quota loses), Score and **Boss Relief** rewards (each pledged Movement met takes a share of a Movement off that Week's
Boss Quota, up to a cap), and a **forecast**: the Day played 3 more times with other luck (Incidents, wind).

**Pledging too high** (planner, win rate · missed pledges per Run):

| Habit | Miss loses the Run | Miss costs $500 / Movement |
|---|---|---|
| never pledge | 40% · 0 | 40% · 0 |
| 95% of the trend | 10% · 0.8 | 40% · 1.4 (+147k) |
| the trend | 0% · 1.0 (lost by Day 5) | 40% · 3.3 (+123k) |
| 110% of the trend | 0% · 1.0 (lost on Day 2) | 40% · 8.0 (+91k) |
| 95% of the forecast's middle | 30% · 0.4 | 40% · 0.4 (+188k) |
| the forecast's middle | 0% · 1.0 | 40% · 1.8 (+201k) |
| the forecast's lowest | 10% · 0.8 | 40% · 1.2 (+212k) |

The reactive player never wins either way; losing on a missed pledge only ends its Runs sooner (median Day 5–13 instead
of 19).

**Rewards** (pledging exactly what the Day brings, so no pledge is missed):

| Reward per pledged Movement | planner | reactive |
|---|---|---|
| $250 | 40% | 0% |
| Score 250 | 40% (Air Miles +7%) | 0% |
| Boss Relief 0.25, at most 15% off | **60%** | 0% (median Day 26, was 20) |
| Boss Relief 0.5, at most 25% off | **90%** | **20%** |
| $250 + Score 250 + Relief 0.25 ≤ 15% | 60% | 0% |

- **Losing the Run on a missed pledge is too harsh.** A pledge is made on ~20 weekdays, so even a small daily risk adds
  up: pledging the lowest of three forecasts still lost 8 of 10 planner Runs. With the softer mode no habit changes the
  win rate, and over-pledging stays visible as missed pledges.
- **At $500 per Movement short, over-pledging still pays** (110% of the trend: 8 misses, still +91k). The penalty must be
  steeper than the reward, or a miss should also cost something that matters (e.g. the Week's Boss Relief so far).
- **Boss Relief is the only reward that changes Runs**, because Runs are lost on Boss Days. 0.25 per Movement capped at
  15% puts the planner at 60%, inside its 50–70% target; 0.5 capped at 25% makes it too easy (90%).
- **Money and Score don't change who wins** (Score adds a few percent of Air Miles).
- **A forecast from replaying the Day gives the answer away:** other luck changes a Day's Movements by 0–1 most days
  and ~5% on a bad one (an Incident). Shown in Plan Mode it would make pledging nearly risk-free. A forecast for the
  Player needs to be rougher (e.g. a range from recent Days), or the pledge stops being a decision.

### Third round: the rule set (7 Dec 2026, now in the game; 10 seeds)

No pledging below the normal Quota; a met pledge earns Boss Relief 0.25 per pledged Movement (at most 15% off the Boss
Quota), no Money; a missed one (normal Quota met) wipes the Week's Relief and costs Money per Movement short, and the Run
goes on. "Recent Days" is the `trend` habit: what the last 3 Days reached of their possible Movements.

| Planner pledges… | $0 per Movement short | $500 (chosen) | $1,000 | missed per Run |
|---|---|---|---|---|
| never | 40% | 40% | 40% | 0 |
| 90% of recent Days | **60%** | **60%** | **60%** | 0.1 |
| recent Days | 40% | 50% (−20k) | 50% (−39k) | 3.3 |
| 110% of recent Days | 40% | 40% (−43k) | 40% (−118k) | 8.6 |
| exactly the real Day | 60% | 60% | 60% | 0 |

The reactive player stays at 0% with any habit (median Day 19; pledging the real Day: Day 20).

- **A careful pledge pays, a greedy one doesn't:** 90% of recent Days misses almost never and lifts the planner from 40%
  to 60%, inside its 50–70% target; pledging all of it or more misses every few Days, loses the Relief again and ends up
  where never pledging does, a bit poorer. Over-pledging costs the reward, not the Run.
- **The Money penalty doesn't change who wins** (Money isn't what the planner lacks); $500 per Movement short makes a
  miss sting without ruining a Run.
- `pledge` in the lab plays these habits with the game's rule set, plus Relief 0.5 capped at 25% for comparison.

## Next steps

1. Decide how adding Stands should work on a first Run: cheaper Taxiways, Remote Stands always available (and the
   Unlockable replaced), or more room for Contact Stands in the Starting Airport. Then re-run.
2. Make the planner build and use Support Buildings and Fire & Rescue, so those items can be priced too.
3. Keep improving the planner towards a real expert (layouts, timing), then check the targets again.
