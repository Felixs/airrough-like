import { optionFields, wireOptionFields } from './options';
import type { Purchase } from '../app/progress';
import { metaShop, type BoostId, type MetaState, type ShopItem, type UnlockableId } from '../sim/meta';
import { AIRPORT_NAME_MAX, cleanAirportName } from '../sim/airportNames';
import { parseSeed, type RunState } from '../sim/run';
import type { Options } from '../sim/save';
import { dayName } from './dayEnd';
import { logo } from './logo';
import { esc, money } from '../sim/text';

type Tab = 'play' | 'shop' | 'options' | 'about';

export interface MainMenuHandlers {
  onContinue(): void;
  /** Starts a Run with the Airport Name the Player kept or typed; with a seed to replay a particular Run. */
  onNewRun(seed: number | null, airportName: string): void;
  /** Starts today's Daily Challenge with the Airport Name. */
  onDailyRun(airportName: string): void;
  /** Buys on the latest saved progress (another tab may have spent meanwhile); returns the progress to show. */
  onBuy(purchase: Purchase): MetaState;
  onOptions(options: Options): void;
  onResetProgress(): void;
}

/** The Main Menu: Continue · New Run · Unlockables & Boosts · Options · About. */
export function showMainMenu(
  root: HTMLElement,
  state: {
    meta: MetaState;
    saved: RunState | null;
    options: Options;
    /** A new random Airport Name to suggest (called once when the menu opens and on every Roll). */
    suggestName: () => string;
    /** Today's Daily Challenge and the best Score on it so far in this browser. */
    daily: { readonly date: string; readonly best: number | null };
  },
  handlers: MainMenuHandlers,
): void {
  let { meta, options } = state;
  const saved = state.saved;
  let tab: Tab = 'play';
  let confirmReset = false;
  // the New Run's Airport Name: a random suggestion the Player may keep, roll again or type over
  let suggested = state.suggestName();
  let airportName = suggested;
  const el = document.createElement('div');
  el.className = 'menu';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Main Menu');
  root.appendChild(el);

  const SHORT = 'Not enough Air Miles';
  // "Not enough Air Miles" is said once above the lists; such items are dimmed with their price in red instead
  const cannotAfford = (i: ShopItem) => i.reason !== 'Owned' && i.reason !== 'Max level' && i.cost > meta.airMiles;
  const item = (kind: 'unlock' | 'boost', i: ShopItem) => `
    <button type="button" class="offer${i.locked ? ' locked' : ''}${cannotAfford(i) ? ' short' : ''}" data-${kind}="${i.id}" ${i.available ? '' : 'disabled'} title="${esc(i.effect + (i.reason === SHORT ? ` · needs ✈ ${i.cost - meta.airMiles} more` : ''))}">
      <b>${i.locked ? '🔒 ' : ''}${esc(i.name)}${i.maxLevel > 1 ? ` ${i.level}/${i.maxLevel}` : ''}</b>
      <span class="cost">${i.reason === 'Owned' ? '✓ Owned' : i.reason === 'Max level' ? 'Max' : `✈ ${i.cost.toLocaleString('en-US')}`}</span>
      <small class="effect">${esc(i.effect)}${i.reason && i.reason !== 'Owned' && i.reason !== 'Max level' && i.reason !== SHORT ? ` · ${esc(i.reason)}` : ''}</small></button>`;

  /** The right side of the Play tab: where the Player stands between Runs, and the controls. */
  const career = () => {
    const shop = metaShop(meta);
    const owned = shop.unlockables.filter((u) => u.reason === 'Owned').length;
    const levels = shop.boosts.reduce((n, b) => n + b.level, 0);
    const next = [...shop.unlockables, ...shop.boosts]
      .filter((i) => i.reason !== 'Owned' && i.reason !== 'Max level' && !i.locked)
      .sort((a, b) => a.cost - b.cost)[0];
    return `<aside class="career">
      <h3>Your career</h3>
      <dl><dt>Runs played</dt><dd>${meta.lifetime.runs}</dd><dt>Air Miles</dt><dd>✈ ${meta.airMiles.toLocaleString('en-US')}</dd>
        <dt>Unlockables</dt><dd>${owned} / ${shop.unlockables.length}</dd><dt>Boost levels</dt><dd>${levels}</dd></dl>
      ${next ? `<p class="lead">Next within reach: <b>${esc(next.name)}</b> for ✈ ${next.cost.toLocaleString('en-US')}${next.cost > meta.airMiles ? ` (✈ ${(next.cost - meta.airMiles).toLocaleString('en-US')} to go)` : ' (you can buy it now)'}.</p>` : ''}
      <h3>Controls</h3>
      <dl class="keys"><dt><kbd>Space</kbd></dt><dd>Pause / resume</dd><dt><kbd>1</kbd>–<kbd>5</kbd></dt><dd>Live, 1×, 2×, 4×, 8×</dd>
        <dt><kbd>D</kbd> / <kbd>M</kbd></dt><dd>Low fuel: Divert / Mayday</dd><dt><kbd>T</kbd> <kbd>S</kbd> <kbd>B</kbd> <kbd>R</kbd> <kbd>U</kbd> <kbd>L</kbd> <kbd>M</kbd> <kbd>D</kbd></dt><dd>Build tools</dd>
        <dt><kbd>Enter</kbd> / <kbd>Ctrl Z</kbd></dt><dd>Confirm / undo building</dd></dl>
    </aside>`;
  };

  const render = (focus?: string) => {
    const shop = metaShop(meta);
    const body: Record<Tab, () => string> = {
      play: () => `
        <div class="play-layout"><div class="play">
          ${saved ? `<button type="button" class="primary big" data-go="continue">Continue<small>${saved.status === 'won' ? 'Won Run' : `Next: ${dayName(saved.week, saved.weekday)}`}${saved.endless ? ' · Endless' : ''} · ${money(saved.money)} · ${saved.stats.daysSurvived} Days survived</small></button>` : ''}
          <label class="name-input">Airport name <small>(keep it, roll another or type your own)</small>
            <span class="name-row"><input type="text" id="name-input" value="${esc(airportName)}" maxlength="${AIRPORT_NAME_MAX}" autocomplete="off" spellcheck="false"><button type="button" class="secondary small" data-go="roll-name" title="Another random name">↻ Roll</button></span></label>
          <button type="button" class="${saved ? 'secondary' : 'primary'} big" data-go="new">New Run${saved ? '<small>Replaces the saved Run</small>' : ''}</button>
          <button type="button" class="secondary big" data-go="daily">Daily Challenge<small>Today's Run (${state.daily.date}), the same for everyone, without Unlockables or Boosts · ${state.daily.best === null ? 'not played yet' : `your best: ${state.daily.best.toLocaleString('en-US')}`}${saved ? ' · Replaces the saved Run' : ''}</small></button>
          <label class="seed-input">Seed <small>(optional: replay a Run or a bug report)</small><input type="text" inputmode="numeric" id="seed-input" placeholder="random" autocomplete="off" aria-describedby="seed-error"><span id="seed-error" class="seed-error" role="alert" hidden>Not a seed: a whole number from 1 to 4,294,967,295 (or a pasted bug-report line).</span></label>
          <p class="lead">Survive four Weeks. Every Day has a Daily Quota of Movements, and missing one ends the Run. Spend Air Miles from finished Runs on Unlockables and Boosts.</p>
        </div>${career()}</div>`,
      shop: () => `
        <p class="shop-note">You have <b>✈ ${meta.airMiles.toLocaleString('en-US')}</b>. Dimmed items with a red price need more Air Miles: finish Runs to earn them (more for more Days and Movements).</p>
        <div class="shop-cols">
          <section><h3>Unlockables <small>bought once, in every later Run</small></h3><div class="offers">${shop.unlockables.map((u) => item('unlock', u)).join('')}</div></section>
          <section><h3>Boosts <small>permanent bonuses in levels</small></h3><div class="offers">${shop.boosts.map((b) => item('boost', b)).join('')}</div></section>
        </div>`,
      options: () => `
        <div class="options">
          ${optionFields(options)}
          <div class="danger-zone"><h3>Reset progress</h3><p class="lead">Deletes Air Miles, Unlockables, Boosts and the saved Run.</p>
            ${confirmReset ? '<button type="button" class="danger" data-go="reset-yes">Yes, delete everything</button> <button type="button" class="secondary small" data-go="reset-no">Cancel</button>' : '<button type="button" class="secondary small" data-go="reset">Reset progress…</button>'}</div>
        </div>`,
      about: () => `
        <div class="about">
          <h3>How to play</h3>
          <ol>
            <li><b>Plan Mode</b>: before each Day, read the Forecast and Run Calendar, buy upgrades and use <b>Build</b> to add Taxiways, Stands, Holding Bays, Runways and buildings. Demolish refunds everything for now, so experiment.</li>
            <li><b>Live Day</b>: the ATC Tower handles every aircraft by itself. Watch the Quota bar, the Holding strips (fuel!) and the Alerts. Use <b>Emergency Actions</b> when traffic piles up; when an aircraft runs low on fuel you decide: divert it, or declare a Mayday.</li>
            <li><b>Daily Quota</b>: every landing and takeoff is a Movement. Miss the Quota once and the Run is over. Saturdays are Rush Days, Sundays Boss Days with a Boss Twist you can see coming in the Run Calendar.</li>
            <li><b>Money</b>: aircraft pay when they unload and when they take off. Upkeep is paid at midnight. You may go into Debt, but then you can't build.</li>
            <li><b>Between Runs</b>: the Air Miles you earn buy Unlockables (buildings and features) and Boosts.</li>
          </ol>
          <h3>Bug reports</h3>
          <p class="lead">Every Run has a seed (shown in Plan Mode, the Day report and at the end of a Run). Click it to copy the bug-report info (seed, Week, Day, build) and include it with what happened. Typing the seed under New Run replays the same Run.</p>
          <h3>About</h3>
          <p class="lead">Airport Auto Battler: a roguelite about running an airport. Designed by Felix, built with Claude. Aircraft art and callsigns are fictional flavour.</p>
        </div>`,
    };
    el.innerHTML = `
      <div class="menu-card">
        <header><span class="brand">${logo(96)}<h1>Airport Auto Battler</h1></span><span class="miles" title="Air Miles">✈ ${meta.airMiles.toLocaleString('en-US')}</span></header>
        <nav class="tabs" role="tablist">${(['play', 'shop', 'options', 'about'] as Tab[]).map((t) => `<button type="button" role="tab" data-tab="${t}" aria-selected="${t === tab}">${{ play: 'Play', shop: 'Unlockables & Boosts', options: 'Options', about: 'About' }[t]}</button>`).join('')}</nav>
        <div class="menu-body">${body[tab]()}</div>
      </div>`;
    const target = focus
      ? el.querySelector<HTMLElement>(`[data-unlock="${focus}"],[data-boost="${focus}"]`)
      : el.querySelector<HTMLElement>(`[data-tab="${tab}"]`);
    target?.focus();
  };

  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b || b.disabled) return;
    if (b.dataset.tab) {
      tab = b.dataset.tab as Tab;
      confirmReset = false;
      render();
      return;
    }
    const go = b.dataset.go;
    if (go === 'continue' || go === 'new') {
      const field = el.querySelector<HTMLInputElement>('#seed-input');
      const seed = parseSeed(field?.value);
      // a typed seed that isn't one is refused, never replaced by a random Run
      if (go === 'new' && field && field.value.trim() !== '' && seed === null) {
        field.setAttribute('aria-invalid', 'true');
        const error = el.querySelector<HTMLElement>('#seed-error');
        if (error) error.hidden = false;
        field.focus();
        return;
      }
      el.remove();
      if (go === 'continue') handlers.onContinue();
      else handlers.onNewRun(seed, cleanAirportName(airportName, suggested));
      return;
    }
    if (go === 'daily') {
      el.remove();
      handlers.onDailyRun(cleanAirportName(airportName, suggested));
      return;
    }
    if (go === 'roll-name') {
      suggested = state.suggestName();
      airportName = suggested;
      const input = el.querySelector<HTMLInputElement>('#name-input');
      if (input) input.value = airportName;
      return;
    }
    if (go === 'reset') confirmReset = true;
    if (go === 'reset-no') confirmReset = false;
    if (go === 'reset-yes') {
      el.remove();
      handlers.onResetProgress();
      return;
    }
    if (b.dataset.unlock) meta = handlers.onBuy({ kind: 'unlock', id: b.dataset.unlock as UnlockableId });
    if (b.dataset.boost) meta = handlers.onBuy({ kind: 'boost', id: b.dataset.boost as BoostId });
    render(b.dataset.unlock ?? b.dataset.boost);
  });
  el.addEventListener('input', (e) => {
    const t = e.target as HTMLElement;
    if (t.id === 'name-input') airportName = (t as HTMLInputElement).value;
    if (t.id === 'seed-input') {
      t.removeAttribute('aria-invalid');
      const error = el.querySelector<HTMLElement>('#seed-error');
      if (error) error.hidden = true;
    }
  });
  el.addEventListener('keydown', (e) => {
    // Enter in the name field starts the Run, like the button below it
    if (e.key === 'Enter' && (e.target as HTMLElement).id === 'name-input')
      el.querySelector<HTMLButtonElement>('[data-go="new"]')?.click();
  });
  wireOptionFields(
    el,
    () => options,
    (next) => {
      options = next;
      handlers.onOptions(options);
    },
  );
  render();
}
