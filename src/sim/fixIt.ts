/**
 * Fix-it: each Bottleneck in the Day report gets a button that takes the Player to its fix. Stands full opens Build
 * Mode with a ghost of the missing Stand already in the best free spot (see build.ts → suggestStand); a Taxiway jam
 * opens Build Mode on the Taxiway tool; the others point at the Plan Mode upgrades that help.
 */
import type { Bottleneck } from './analysis';
import type { SizeClass } from './layout';
import type { UpgradeId } from './plan';

export type FixIt =
  | { readonly kind: 'stand'; readonly size: SizeClass; readonly serves: 'terminal' | 'cargoHub' }
  | { readonly kind: 'taxiway' }
  | { readonly kind: 'upgrades'; readonly ids: readonly UpgradeId[] };

/** The upgrades that help each kind of Bottleneck, best first (as its fix text says). */
export const FIX_UPGRADES: Partial<Record<Bottleneck['kind'], readonly UpgradeId[]>> = {
  runway: ['radar', 'controllerTraining'],
  closed: ['fireRescue', 'surface'],
  incident: ['groundRadar', 'fireRescue'],
  lights: ['surface'],
};

/** Where the Fix-it button of a Bottleneck leads; null when there is nothing to point at. */
export function fixItFor(b: Bottleneck): FixIt | null {
  if (b.kind === 'stands') return b.stand ? { kind: 'stand', ...b.stand } : null;
  if (b.kind === 'taxiway') return { kind: 'taxiway' };
  const ids = FIX_UPGRADES[b.kind];
  return ids ? { kind: 'upgrades', ids } : null;
}

/** The button's words. */
export function fixItLabel(fix: FixIt): string {
  if (fix.kind === 'stand') return '🔧 Place the Stand';
  if (fix.kind === 'taxiway') return '🔧 Draw a Taxiway';
  return '🔧 Show upgrades';
}
