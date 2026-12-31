import { beforeAll, describe, expect, it } from 'vitest';
import { grenades } from '../../src/content/grenades';
import { throwables } from '../../src/content/throwables';
import { weapons } from '../../src/content/weapons';
import { MAX_HEALTH } from '../../src/core/constants';
import { bulletDamage } from '../../src/core/damage';
import { segmentPlayer } from '../../src/core/hit';
import { createMatch } from '../../src/core/match';
import { createMover, type Mover } from '../../src/core/movement';
import type { MatchEvent } from '../../src/core/types';
import { cmd, flatMap } from '../helpers';

describe('what a bullet does', () => {
  const sniper = weapons.get('sniper');

  it('the sniper is at full strength, twice the old 80, up to 40 m', () => {
    for (const m of [1, 20, 40]) expect(bulletDamage(sniper, m, false)).toBe(160);
  });
  it('then falls in a straight line to 80% of full health at 120 m', () => {
    expect([60, 80, 100].map((m) => bulletDamage(sniper, m, false))).toEqual([140, 120, 100]);
    expect(bulletDamage(sniper, 120, false)).toBe(0.8 * MAX_HEALTH);
  });
  it('and never goes below that, however far', () => {
    for (const m of [121, 200, 500, 2000]) expect(bulletDamage(sniper, m, false)).toBe(80);
  });
  it('the rifle and pistol lose nothing with distance', () => {
    expect([bulletDamage(weapons.get('rifle'), 500, false), bulletDamage(weapons.get('pistol'), 500, false)]).toEqual([30, 25]);
  });
  it('a player lying down is hit along the ground behind the head, not at chest height', () => {
    const across = (y: number) => segmentPlayer({ x: -5, y, z: 1 }, { x: 5, y, z: 1 }, { x: 0, y: 0, z: 0 }, false, 0);
    expect(across(0.25)).toMatchObject({ head: false });
    expect(across(1.1)).toBeNull();
    const fromBehind = segmentPlayer({ x: 0, y: 0.25, z: 5 }, { x: 0, y: 0.25, z: -5 }, { x: 0, y: 0, z: 0 }, false, 0);
    expect(fromBehind).toMatchObject({ head: false });
  });
  it('the head takes four times as much from every gun', () => {
    for (const w of weapons.all()) {
      for (const m of [5, 500]) expect(bulletDamage(w, m, true)).toBe(4 * bulletDamage(w, m, false));
    }
  });
});

describe('in a match', () => {
  let mover: Mover;
  beforeAll(async () => { mover = await createMover(flatMap); });

  /** 'a' fires one level (or aimed low) shot at 'b', standing `away` metres ahead */
  function shot(primary: string, away: number, atHeight: number) {
    const map = { ...flatMap, spawns: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -away }] };
    const match = createMatch({ map, mover, weapons, grenades, throwables, random: () => 0 });
    match.addPlayer('a', 'A', primary);
    match.addPlayer('b', 'B');
    const slot = weapons.all().findIndex((w) => w.id === primary);
    const events: MatchEvent[] = match.tick(1 / 60);
    match.applyInput('a', cmd({ seq: 1, fire: true, slot, pitch: Math.atan2(atHeight - 1.6, away), viewTimeMs: match.snapshot().timeMs }));
    for (let i = 0; i < 60; i++) events.push(...match.tick(1 / 60));
    const b = match.snapshot().players.find((p) => p.id === 'b')!;
    return { b, events };
  }
  const HEAD = 1.62;

  it('a sniper body shot kills close up', () => {
    expect(shot('sniper', 30, 1.1).b.alive).toBe(false);
  });
  it('a sniper body shot from far off takes 80, and does not kill', () => {
    const { b } = shot('sniper', 150, 1);
    expect([b.alive, b.health]).toEqual([true, 20]);
  });
  it('a sniper head shot from far off kills', () => {
    expect(shot('sniper', 150, HEAD).b.alive).toBe(false);
  });
  it.each(['rifle', 'sniper', 'pistol'])('one %s shot to the head kills', (id) => {
    expect(shot(id, 25, HEAD).b.alive).toBe(false);
  });
  it.each(['rifle', 'sniper', 'pistol'])('a %s kill says which gun did it', (id) => {
    expect(shot(id, 25, HEAD).events).toContainEqual({ type: 'kill', killer: 'a', victim: 'b', weapon: id });
  });
});

describe('the kill says what did it', () => {
  let mover: Mover;
  beforeAll(async () => { mover = await createMover(flatMap); });

  it('names the grenade when a blast kills', () => {
    const match = createMatch({ map: flatMap, mover, weapons, grenades, throwables, random: () => 0 });
    match.addPlayer('a', 'A');
    const events: MatchEvent[] = [];
    // dropped at their own feet, twice: the blast takes nearly all a player has
    for (let seq = 1; seq <= 600; seq++) {
      match.applyInput('a', cmd({ seq, pitch: -1.5, grenade: seq === 1 || seq === 200 ? 'frag' : '' }));
      events.push(...match.tick(1 / 60));
    }
    expect(events).toContainEqual({ type: 'kill', killer: 'a', victim: 'a', weapon: 'frag' });
  });
});
