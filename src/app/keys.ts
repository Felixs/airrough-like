/**
 * Keyboard shortcuts. O opens the Options (except over the Main Menu or the Options themselves). On a Live Day:
 * Space pauses and resumes, 1–5 pick Live / 1× / 2× / 4× / 8×, D / M answer a Fuel Alert (Divert / Mayday), V resets
 * the camera. In a replay: Space plays and pauses, Esc closes it, V resets the camera.
 */
import { REAL_TIME, type Speed } from '../sim/clock';

export type KeyCommand =
  | { readonly kind: 'options' }
  | { readonly kind: 'resetCamera' }
  | { readonly kind: 'togglePause' }
  | { readonly kind: 'speed'; readonly speed: Speed }
  | { readonly kind: 'fuel'; readonly choice: 'divert' | 'mayday' }
  | { readonly kind: 'toggleReplay' }
  | { readonly kind: 'closeReplay' };

/** The key pressed, and where the focus was. */
export interface KeyPress {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  /** Typing in a text field or a list (keys are its own). */
  readonly inField: boolean;
  /** On a button (Space presses the button). */
  readonly onButton: boolean;
}

/** What is on screen. */
export interface KeyContext {
  readonly menuOpen: boolean;
  readonly optionsOpen: boolean;
  readonly replaying: boolean;
  /** A Live Day is under way. */
  readonly dayRunning: boolean;
  /** The Day is stopped for a Fuel Alert. */
  readonly fuelAlert: boolean;
}

const SPEED_KEYS: Readonly<Record<string, Speed>> = { '1': REAL_TIME, '2': 1, '3': 2, '4': 4, '5': 8 };

/** The command a key press gives, if any. */
export function keyCommand(press: KeyPress, at: KeyContext): KeyCommand | null {
  if (press.ctrlKey || press.metaKey || press.altKey || press.inField) return null;
  const key = press.key.toLowerCase();
  const space = press.key === ' ' && !press.onButton;
  if (key === 'o') return at.menuOpen || at.optionsOpen ? null : { kind: 'options' };
  if (at.replaying) {
    if (press.key === 'Escape') return { kind: 'closeReplay' };
    if (space) return { kind: 'toggleReplay' };
    return key === 'v' ? { kind: 'resetCamera' } : null;
  }
  if (!at.dayRunning) return null;
  if (at.fuelAlert && (key === 'd' || key === 'm')) return { kind: 'fuel', choice: key === 'd' ? 'divert' : 'mayday' };
  if (space) return { kind: 'togglePause' };
  const speed = SPEED_KEYS[press.key];
  if (speed !== undefined) return { kind: 'speed', speed };
  return key === 'v' ? { kind: 'resetCamera' } : null;
}

/** Commands whose key would otherwise also do something in the page (Space scrolls or presses a button). */
export const claimsKey = (c: KeyCommand) => c.kind === 'togglePause' || c.kind === 'toggleReplay' || c.kind === 'fuel';
