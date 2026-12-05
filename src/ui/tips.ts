import type { Tip } from '../app/tips';

export interface TipCard {
  show(tip: Tip | null): void;
}

/**
 * The first-time Tip card, low in the middle of the screen over whatever is open (Plan Mode, a Live Day, the Day
 * report). It stays until "Got it" (the Day keeps running); "No more tips" turns the Option off.
 */
export function mountTipCard(onDismiss: () => void, onTurnOff: () => void): TipCard {
  const el = document.createElement('aside');
  el.className = 'tip-card';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-label', 'Tip');
  el.hidden = true;
  el.innerHTML = `<p class="tip-kicker">Tip</p><h3></h3><p class="tip-text"></p>
    <div class="tip-actions"><button type="button" class="primary" data-got>Got it</button><button type="button" data-off>No more tips</button></div>`;
  el.querySelector('[data-got]')!.addEventListener('click', onDismiss);
  el.querySelector('[data-off]')!.addEventListener('click', onTurnOff);
  document.body.append(el);
  return {
    show(tip) {
      el.hidden = !tip;
      if (!tip) return;
      el.querySelector('h3')!.textContent = tip.title;
      el.querySelector('.tip-text')!.textContent = tip.text;
    },
  };
}
