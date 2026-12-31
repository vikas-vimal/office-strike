import { describe, expect, it } from 'vitest';
import { isOff, spot } from '../../src/client/hudLayout/apply';
import { HUD_ITEMS } from '../../src/client/hudLayout/items';
import { createLayoutStore } from '../../src/client/hudLayout/store';
import { snoozed } from '../../src/client/install/sheet';

const memory = (saved: Record<string, string> = {}) => ({
  getItem: (key: string) => saved[key] ?? null,
  setItem: (key: string, value: string) => { saved[key] = value; },
  saved,
});
const item = (id: string) => HUD_ITEMS.find((i) => i.id === id)!;

describe('the saved HUD', () => {
  it('keeps what the player changed, one layout for touch and one for desktop', () => {
    const storage = memory();
    let profile: 'touch' | 'desktop' = 'touch';
    const store = createLayoutStore(storage, () => profile);
    store.set('fire', { x: 0.8, y: 0.5, scale: 1.2 });
    store.setOpacity(0.5);
    profile = 'desktop';
    expect(store.layout()).toEqual({ opacity: 1, items: {} });
    const again = createLayoutStore(storage, () => 'touch');
    expect(again.item('fire')).toEqual({ x: 0.8, y: 0.5, scale: 1.2 });
    expect(again.layout().opacity).toBe(0.5);
  });
  it('never lets a part vanish or leave the screen, whatever was saved', () => {
    const storage = memory({ 'fps.hud': JSON.stringify({ version: 1, touch: { opacity: 0, items: { fire: { x: 7, y: -1, scale: 99, opacity: 0, off: 'yes' } } } }) });
    const store = createLayoutStore(storage, () => 'touch');
    expect(store.layout().opacity).toBe(0.25);
    expect(store.item('fire')).toEqual({ x: 1, y: 0, scale: 1.6, opacity: 0.25 });
  });
  it.each(['not json', '{"version":9,"touch":{"opacity":0.3}}', '[1,2]'])('starts clean from %s', (saved) => {
    expect(createLayoutStore(memory({ 'fps.hud': saved }), () => 'touch').layout()).toEqual({ opacity: 1, items: {} });
  });
  it('forgets everything on reset', () => {
    const store = createLayoutStore(memory(), () => 'touch');
    store.set('jump', { off: true });
    store.reset();
    expect(store.item('jump')).toEqual({});
  });
});

describe('placing a part', () => {
  const area = { left: 40, top: 0, width: 800, height: 400 };
  const size = { width: 80, height: 80 };
  it('puts its middle where the share says', () => {
    expect(spot({ x: 0.5, y: 0.5 }, size, area)).toEqual({ x: 440, y: 200 });
  });
  it('keeps the whole part inside, clear of the notch', () => {
    expect(spot({ x: 0, y: 1 }, size, area)).toEqual({ x: 80, y: 360 });
  });
  it('shows a part by default, except the second fire button; the pause button cannot be taken off', () => {
    expect(isOff(item('fire'), {})).toBe(false);
    expect(isOff(item('fireLeft'), {})).toBe(true);
    expect(isOff(item('fireLeft'), { off: false })).toBe(false);
    expect(item('pause').optional).toBe(false);
  });
  it('offers a lie-down button on touch screens that can be taken off', () => {
    expect(item('prone')).toMatchObject({ touchOnly: true, optional: true });
    expect(isOff(item('prone'), {})).toBe(false);
    expect(isOff(item('prone'), { off: true })).toBe(true);
  });
});

describe('"Not now" on the install popup', () => {
  it('holds until its time is up', () => {
    expect(snoozed('2000', 1000)).toBe(true);
    expect(snoozed('2000', 3000)).toBe(false);
    expect(snoozed(null, 1000)).toBe(false);
  });
});
