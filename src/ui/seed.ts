import { runInfo, type RunState } from '../sim/run';

/** The build id (commit or date), injected at build time. */
export const BUILD = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';

/**
 * Copies text to the clipboard; resolves false when the browser refuses. `quiet` skips the old textarea fallback,
 * which takes the keyboard focus (wrong when no click asked for the copy, e.g. an error report during a Day).
 */
export async function copyText(text: string, { quiet = false } = {}): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    if (quiet) return false;
    const area = document.createElement('textarea');
    area.value = text;
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

/** A small "Seed 12345 ⧉" button; clicking copies the bug-report info for the Run. */
export function seedButton(run: RunState): string {
  return `<button type="button" class="seed-chip" data-copy-seed title="Copy bug-report info: ${runInfo(run, BUILD)}">Seed ${run.seed} ⧉</button>`;
}

/** Wires every seed button inside `root` (call after rendering). */
export function wireSeedButtons(root: HTMLElement, run: () => RunState): void {
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-copy-seed]');
    if (!b) return;
    const text = runInfo(run(), BUILD);
    void copyText(text).then((ok) => {
      const before = b.textContent;
      b.textContent = ok ? 'Copied ✓' : text;
      if (ok) setTimeout(() => (b.textContent = before), 1500);
    });
  });
}
