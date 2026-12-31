import { beforeAll, describe, expect, it } from 'vitest';
import { grenades } from '../../src/content/grenades';
import { throwables } from '../../src/content/throwables';
import { weapons } from '../../src/content/weapons';
import { createMatch } from '../../src/core/match';
import { createMover, type Mover } from '../../src/core/movement';
import { cmd, flatMap } from '../helpers';

let mover: Mover;
beforeAll(async () => { mover = await createMover(flatMap); });

function setup() {
  const match = createMatch({ map: flatMap, mover, weapons, grenades, throwables, random: () => 0 });
  match.addPlayer('a', 'A');
  match.addPlayer('b', 'B');
  let seq = 0;
  const ticks = (n: number, input: Parameters<typeof cmd>[0] = {}) => {
    for (let i = 0; i < n; i++) {
      match.applyInput('a', cmd({ viewTimeMs: match.snapshot().timeMs, ...input, seq: ++seq }));
      match.tick(1 / 60);
    }
  };
  const a = () => match.snapshot().players[0]!;
  const b = () => match.snapshot().players[1]!;
  return { match, ticks, a, b };
}
const aim = Math.atan2(1 - 1.6, 20);
const killB = (s: ReturnType<typeof setup>) => {
  for (let i = 0; i < 6 && s.b().alive; i++) { s.ticks(1, { fire: true, pitch: aim }); s.ticks(8, { pitch: aim }); }
};

describe('ammo and loot', () => {
  it('reloading uses up spare ammo, and stops when there is none', () => {
    const s = setup();
    expect([s.a().ammo, s.a().reserve]).toEqual([30, 90]);
    for (let round = 0; round < 6; round++) s.ticks(360, { fire: true, pitch: 1 });
    expect([s.a().ammo, s.a().reserve]).toEqual([0, 0]);
    expect(s.a().reloading).toBe(false);
  });
  it('a dead player leaves a bag where they fell', () => {
    const s = setup();
    killB(s);
    const bags = s.match.snapshot().bags;
    expect(bags).toHaveLength(1);
    expect(bags[0]!.pos.z).toBeCloseTo(-20, 0);
  });
  it('looting with E gives ammo and grenades, once, only when close', () => {
    const s = setup();
    killB(s);
    const spare = s.a().reserve;
    s.ticks(1, { use: true });
    expect(s.match.snapshot().bags).toHaveLength(1); // too far
    s.ticks(400, { moveZ: 1 });
    s.ticks(1, { use: true });
    expect(s.match.snapshot().bags).toHaveLength(0);
    expect(s.a().reserve).toBeGreaterThan(spare);
  });
  it('looting refills grenades, never above three of each', () => {
    const s = setup();
    killB(s);
    s.ticks(1, { grenade: 'frag', pitch: 1 });
    s.ticks(400, { moveZ: 1 });
    expect(s.a().grenades).toEqual({ frag: 2, flash: 3, smoke: 2 });
    s.ticks(1, { use: true });
    expect(s.a().grenades).toEqual({ frag: 3, flash: 3, smoke: 2 });
  });
  it('looting gives the dead player\'s throwables, never more than five', () => {
    const s = setup();
    const hands = weapons.all().length;
    s.ticks(1, { slot: hands, toss: true, item: 'banana', yaw: Math.PI }); // thrown away behind
    s.ticks(70, { slot: hands, yaw: Math.PI });
    s.ticks(1, { slot: hands, toss: true, item: 'brick', yaw: Math.PI });
    expect(s.a().items).toHaveLength(3);
    killB(s);
    s.ticks(400, { moveZ: 1 });
    s.ticks(1, { use: true });
    expect(s.a().items).toHaveLength(5);
  });
  it.each([[1, 100], [2, 80]])('looting after %i hits restores health to %i, never above full', (hits, healed) => {
    const s = setup();
    for (let i = 1; i <= hits; i++) {
      s.match.applyInput('b', cmd({ seq: i * 2, yaw: Math.PI, pitch: aim, fire: true, viewTimeMs: s.match.snapshot().timeMs }));
      s.ticks(9);
      s.match.applyInput('b', cmd({ seq: i * 2 + 1, yaw: Math.PI, pitch: aim }));
      s.ticks(1);
    }
    expect(s.a().health).toBe(100 - hits * 30);
    killB(s);
    s.ticks(400, { moveZ: 1 });
    s.ticks(1, { use: true });
    expect(s.a().health).toBe(healed);
  });
  it('a bag disappears after a minute', () => {
    const s = setup();
    killB(s);
    s.ticks(61 * 60);
    expect(s.match.snapshot().bags).toHaveLength(0);
  });
});
