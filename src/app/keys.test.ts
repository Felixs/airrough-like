import { describe, expect, it } from 'vitest';
import { REAL_TIME } from '../sim/clock';
import { claimsKey, keyCommand, type KeyContext, type KeyPress } from './keys';

const press = (key: string, more: Partial<KeyPress> = {}): KeyPress => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  inField: false,
  onButton: false,
  ...more,
});
const day: KeyContext = { menuOpen: false, optionsOpen: false, replaying: false, dayRunning: true, fuelAlert: false };
const planMode: KeyContext = { ...day, dayRunning: false };
const replay: KeyContext = { ...planMode, replaying: true };

describe('keyboard shortcuts', () => {
  it('picks the speed with 1–5 and pauses with Space on a Live Day', () => {
    expect(keyCommand(press('1'), day)).toEqual({ kind: 'speed', speed: REAL_TIME });
    expect(keyCommand(press('2'), day)).toEqual({ kind: 'speed', speed: 1 });
    expect(keyCommand(press('5'), day)).toEqual({ kind: 'speed', speed: 8 });
    expect(keyCommand(press(' '), day)).toEqual({ kind: 'togglePause' });
    expect(keyCommand(press('V'), day)).toEqual({ kind: 'resetCamera' });
  });

  it('answers a Fuel Alert with D or M, and only during one', () => {
    const alert = { ...day, fuelAlert: true };
    expect(keyCommand(press('d'), alert)).toEqual({ kind: 'fuel', choice: 'divert' });
    expect(keyCommand(press('M'), alert)).toEqual({ kind: 'fuel', choice: 'mayday' });
    expect(keyCommand(press('d'), day)).toBeNull();
  });

  it('leaves Live Day keys alone between Days', () => {
    for (const key of [' ', '2', 'd', 'v']) expect(keyCommand(press(key), planMode)).toBeNull();
  });

  it('controls a replay with Space, Esc and V, and nothing else', () => {
    expect(keyCommand(press(' '), replay)).toEqual({ kind: 'toggleReplay' });
    expect(keyCommand(press('Escape'), replay)).toEqual({ kind: 'closeReplay' });
    expect(keyCommand(press('v'), replay)).toEqual({ kind: 'resetCamera' });
    expect(keyCommand(press('2'), replay)).toBeNull();
  });

  it('opens the Options with O anywhere but over the Main Menu or the Options', () => {
    for (const at of [day, planMode, replay]) expect(keyCommand(press('O'), at)).toEqual({ kind: 'options' });
    expect(keyCommand(press('o'), { ...planMode, menuOpen: true })).toBeNull();
    expect(keyCommand(press('o'), { ...day, optionsOpen: true })).toBeNull();
  });

  it('ignores keys with modifiers, while typing, and Space on a button', () => {
    expect(keyCommand(press('o', { ctrlKey: true }), day)).toBeNull();
    expect(keyCommand(press('2', { metaKey: true }), day)).toBeNull();
    expect(keyCommand(press('o', { inField: true }), day)).toBeNull();
    expect(keyCommand(press(' ', { onButton: true }), day)).toBeNull();
    expect(keyCommand(press(' ', { onButton: true }), replay)).toBeNull();
  });

  it('claims Space and the Fuel Alert keys so the page does nothing else with them', () => {
    expect(claimsKey({ kind: 'togglePause' })).toBe(true);
    expect(claimsKey({ kind: 'toggleReplay' })).toBe(true);
    expect(claimsKey({ kind: 'fuel', choice: 'divert' })).toBe(true);
    expect(claimsKey({ kind: 'options' })).toBe(false);
  });
});
