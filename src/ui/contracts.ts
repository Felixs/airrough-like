import { CONTRACT_RULES, contractDef, type ContractRef } from '../sim/contracts';
import { canRerollContracts, contractRerollPrice, type RunState } from '../sim/run';
import { esc } from '../sim/text';

const KIND_LABEL = { standard: '', tradeOff: 'Trade-off', growth: 'Growth' } as const;

/** One Contract as a card (the offer) or a compact row (Plan Mode). */
export function contractCard(ref: ContractRef, index?: number): string {
  const def = contractDef(ref.id);
  const kind = KIND_LABEL[def.kind];
  const inner = `<span class="c-icon" aria-hidden="true">${def.icon}</span>
    <b class="c-name">${esc(def.name)}</b>${kind ? `<span class="c-kind ${def.kind}">${kind}</span>` : ''}
    <span class="c-gives">${esc(def.describe(ref.tier))}</span>
    ${def.catch ? `<span class="c-catch">Catch: ${esc(def.catch)}</span>` : ''}`;
  return index === undefined
    ? `<div class="contract">${inner}</div>`
    : `<button type="button" class="contract" data-contract="${index}" aria-keyshortcuts="${index + 1}">${inner}<span class="c-key">${index + 1}</span></button>`;
}

/**
 * After a won Week: "Week won, pick an Airline Contract". Three cards, a Reroll button (three new ones for money)
 * and a Skip button; `onChoice` gets the index of the Contract signed, null for Skip or 'reroll'.
 */
export function showContractOffer(
  root: HTMLElement,
  run: RunState,
  onChoice: (index: number | null | 'reroll') => void,
): void {
  const offer = run.contractOffer ?? [];
  const won = run.history[run.history.length - 1]?.week ?? run.week - 1;
  const el = document.createElement('div');
  el.className = 'overlay';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Pick an Airline Contract');
  const signed = run.contracts ?? [];
  const price = contractRerollPrice(run) ?? 0;
  const fresh = canRerollContracts(run);
  const canReroll = fresh && run.money >= price;
  el.innerHTML = `
    <div class="card contract-offer">
      <button type="button" class="options-button corner" data-options aria-keyshortcuts="O" title="Options (O)">⚙ Options</button>
      <h2>Week ${won} won · pick an Airline Contract</h2>
      <p class="lead">It lasts the rest of the Run: it changes which flights come and pays a bonus, so you know which way to grow the airport.</p>
      <div class="contracts">${offer.map((c, i) => contractCard(c, i)).join('')}</div>
      <div class="offer-foot">
        ${signed.length ? `<span class="signed">Signed: ${signed.map((c) => `${contractDef(c.id).icon} ${esc(contractDef(c.id).name)}`).join(' · ')}</span>` : '<span></span>'}
        <span class="offer-buttons">
          <button type="button" class="reroll" aria-keyshortcuts="R" ${canReroll ? '' : 'disabled'} title="${canReroll ? 'Three different Contracts; the price rises with each reroll and each Week' : fresh ? `Needs $${price.toLocaleString('en-US')}` : 'No other Contracts left to offer'}">↻ Reroll · −$${price.toLocaleString('en-US')}</button>
          <button type="button" class="skip" aria-keyshortcuts="S">Skip · +$${CONTRACT_RULES.skipMoney.toLocaleString('en-US')}</button>
        </span>
      </div>
    </div>`;
  const choose = (index: number | null | 'reroll') => {
    window.removeEventListener('keydown', onKey);
    el.remove();
    onChoice(index);
  };
  const onKey = (e: KeyboardEvent) => {
    // Ctrl+1 (switch tab), Ctrl+R (reload) and a held key are not picks: the choice is saved at once and can't be undone
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (document.querySelector('.options-dialog')) return; // the keys belong to the Options dialog over it
    if ((e.target as HTMLElement | null)?.closest?.('input, select, textarea')) return;
    const n = Number(e.key);
    if (n >= 1 && n <= offer.length) choose(n - 1);
    else if (e.key === 's' || e.key === 'S') choose(null);
    else if ((e.key === 'r' || e.key === 'R') && canReroll) choose('reroll');
  };
  window.addEventListener('keydown', onKey);
  for (const b of el.querySelectorAll<HTMLButtonElement>('button[data-contract]'))
    b.addEventListener('click', () => choose(Number(b.dataset.contract)));
  el.querySelector('button.skip')!.addEventListener('click', () => choose(null));
  el.querySelector('button.reroll')!.addEventListener('click', () => choose('reroll'));
  root.appendChild(el);
  el.querySelector<HTMLButtonElement>('button[data-contract]')?.focus();
}
