import { SONGS } from '../audio/music';
import { reduceMotion, type Options } from '../sim/save';

/** The Options fields (speed, pop-ups, music, sound, background, motion), shared by the Main Menu and the in-game dialog. */
export function optionFields(options: Options): string {
  return `
          <label>Look <select data-opt="theme">${[
            ['dark', 'Dark (night shift)'],
            ['light', 'Light (tower by day)'],
          ]
            .map(([v, l]) => `<option value="${v}"${(options.theme ?? 'dark') === v ? ' selected' : ''}>${l}</option>`)
            .join('')}</select></label>
          <label>Starting speed <select data-opt="defaultSpeed">${[1, 2, 4, 8].map((v) => `<option value="${v}"${options.defaultSpeed === v ? ' selected' : ''}>${v}×</option>`).join('')}</select></label>
          <label class="check"><input type="checkbox" data-opt="autoSlow" ${options.autoSlow ? 'checked' : ''}> Auto-slow: 1× while aircraft land or take off</label>
          <label class="check"><input type="checkbox" data-opt="highlights" ${options.highlights !== false ? 'checked' : ''}> Highlights: at 2× and faster, slow down for a moment and show what is happening (Crashes, Incidents, jams, Stands full, Holding stack)</label>
          <label class="check"><input type="checkbox" data-opt="radarView" ${options.radarView !== false ? 'checked' : ''}> Radar view: at 4× and 8× show moving aircraft as markers with trails (3D models again when slower, in Highlights and replays)</label>
          <label class="check"><input type="checkbox" data-opt="congestionOverlay" ${options.congestionOverlay !== false ? 'checked' : ''}> Congestion overlay: the map glows red where aircraft stand waiting, and over Stands they wait for</label>
          <label class="check"><input type="checkbox" data-opt="tips" ${options.tips !== false ? 'checked' : ''}> Tips: explain things the first time they happen (each Tip shows once)</label>
          <label class="check"><input type="checkbox" data-opt="eventPopups" ${options.eventPopups ? 'checked' : ''}> Pause with a pop-up on Incidents, Crashes and Diversions</label>
          <label>Music <select data-opt="music">${[['random', 'Random'], ...SONGS.map((s) => [s.id, s.title]), ['off', 'Off']].map(([v, l]) => `<option value="${v}"${(options.music ?? 'random') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
          <label>Music volume <input type="range" min="0" max="100" step="5" data-opt="musicVolume" value="${options.musicVolume ?? 40}" aria-valuetext="${options.musicVolume ?? 40}%"></label>
          <label>Sound effects volume <input type="range" min="0" max="100" step="5" data-opt="sfxVolume" value="${options.sfxVolume ?? 60}" aria-valuetext="${options.sfxVolume ?? 60}%"></label>
          <label class="check"><input type="checkbox" data-opt="atcVoice" ${options.atcVoice !== false ? 'checked' : ''}> Spoken ATC: the Tower reads some clearances, and every Go-Around and Mayday, aloud</label>
          <label class="check"><input type="checkbox" data-opt="runInBackground" ${options.runInBackground ? 'checked' : ''}> Keep the Day running while the game's tab is hidden (otherwise it pauses)</label>
          <label class="check"><input type="checkbox" data-opt="reduceMotion" ${reduceMotion(options) ? 'checked' : ''}> Reduce motion: aircraft lights stay steady instead of flashing${options.reduceMotion === undefined ? ' <small>(following your system setting)</small>' : ''}</label>`;
}

/** Shows the menus and panels in the chosen look (dark or light). */
export function applyTheme(options: Options): void {
  document.documentElement.dataset.theme = options.theme ?? 'dark';
}

/** Reads changes to the Options fields inside `el`; the volume follows its slider while dragged. */
export function wireOptionFields(el: HTMLElement, current: () => Options, onChange: (next: Options) => void): void {
  const onOption = (e: Event) => {
    const input = e.target as HTMLInputElement | HTMLSelectElement;
    const key = input.dataset.opt as keyof Options | undefined;
    if (!key) return;
    const options = current();
    const next: Options =
      key === 'defaultSpeed'
        ? { ...options, defaultSpeed: Number(input.value) as Options['defaultSpeed'] }
        : key === 'music'
          ? { ...options, music: input.value }
          : key === 'theme'
            ? { ...options, theme: input.value === 'light' ? ('light' as const) : ('dark' as const) }
            : key === 'musicVolume' || key === 'sfxVolume'
              ? { ...options, [key]: Number(input.value) }
              : { ...options, [key]: (input as HTMLInputElement).checked };
    if (key === 'musicVolume' || key === 'sfxVolume') input.setAttribute('aria-valuetext', `${input.value}%`);
    applyTheme(next);
    onChange(next);
  };
  el.addEventListener('change', onOption);
  el.addEventListener('input', (e) => {
    const opt = (e.target as HTMLElement).dataset.opt;
    if (opt === 'musicVolume' || opt === 'sfxVolume') onOption(e);
  });
}

/**
 * The Options as a dialog over the game (from Plan Mode or a Live Day): the same fields as the Main Menu's Options.
 * Esc or Close shuts it; `onClose` runs after.
 */
export function showOptionsDialog(
  root: HTMLElement,
  options: Options,
  onChange: (next: Options) => void,
  onClose: () => void,
): void {
  let current = options;
  const el = document.createElement('div');
  el.className = 'overlay options-dialog';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Options');
  el.innerHTML = `<div class="card"><h2>Options</h2><div class="options">${optionFields(current)}</div>
    <p class="lead">Reset progress is in the Main Menu's Options.</p>
    <button type="button" class="primary" data-close>Close <kbd>Esc</kbd></button></div>`;
  wireOptionFields(
    el,
    () => current,
    (next) => {
      current = next;
      onChange(next);
    },
  );
  const close = () => {
    window.removeEventListener('keydown', onKey, true);
    el.remove();
    onClose();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      e.preventDefault();
      close();
    } else e.stopPropagation(); // game keys (Space, speeds, Build tools) stay off while it is open; the fields still work
  };
  window.addEventListener('keydown', onKey, true);
  el.querySelector('[data-close]')!.addEventListener('click', close);
  el.addEventListener('click', (e) => {
    if (e.target === el) close();
  });
  root.appendChild(el);
  el.querySelector<HTMLElement>('select, input')?.focus();
}
