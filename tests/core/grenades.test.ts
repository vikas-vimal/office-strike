import { beforeAll, describe, expect, it } from 'vitest';
import { grenades } from '../../src/content/grenades';
import { throwables } from '../../src/content/throwables';
import { weapons } from '../../src/content/weapons';
import { createMatch } from '../../src/core/match';
import { createMover, type Mover } from '../../src/core/movement';
import { throughSmoke } from '../../src/core/smoke';
import type { MapDef, MatchEvent } from '../../src/core/types';
import { cmd, flatMap } from '../helpers';

// a wall between z=-5 and the second spawn
const walled: MapDef = { ...flatMap, id: 'walled', boxes: [...flatMap.boxes, { center: { x: 0, y: 3, z: -12 }, size: { x: 60, y: 6, z: 1 } }] };
let mover: Mover;
let walledMover: Mover;
beforeAll(async () => { mover = await createMover(flatMap); walledMover = await createMover(walled); });

function setup(map = flatMap, m = mover) {
  const match = createMatch({ map, mover: m, weapons, grenades, throwables, random: () => 0 });
  match.addPlayer('a', 'A');
  match.addPlayer('b', 'B');
  let seq = 0;
  const events: MatchEvent[] = [];
  const ticks = (n: number, input: Parameters<typeof cmd>[0] = {}) => {
    for (let i = 0; i < n; i++) {
      match.applyInput('a', cmd({ ...input, seq: ++seq }));
      events.push(...match.tick(1 / 60));
    }
  };
  const player = (id: string) => match.snapshot().players.find((p) => p.id === id)!;
  return { match, ticks, player, events };
}
/** lobbed so that it comes to rest near b, 20 m ahead */
const lob = 0;

describe('grenades', () => {
  it('is heard when it hits something hard, and not while it rolls or rests', () => {
    const s = setup();
    s.ticks(1, { grenade: 'frag', pitch: lob });
    s.ticks(230, { pitch: lob });
    const bounces = s.events.flatMap((e) => (e.type === 'bounce' ? [e] : []));
    expect(bounces.length).toBeGreaterThan(0);
    expect(bounces.length).toBeLessThan(6); // one for each real knock, none for the tiny hops as it settles
    expect(bounces[0]!.kind).toBe('frag');
    expect(bounces[0]!.pos.y).toBeLessThan(0.1);
  });
  it('flies, bounces and explodes after its fuse', () => {
    const s = setup();
    s.ticks(1, { grenade: 'frag', pitch: lob });
    s.ticks(30, { pitch: lob });
    expect(s.match.snapshot().grenades).toHaveLength(1);
    s.ticks(200);
    expect(s.match.snapshot().grenades).toHaveLength(0);
    const boom = s.events.flatMap((e) => (e.type === 'explode' ? [e] : []));
    expect(boom).toHaveLength(1);
    expect(boom[0]!.pos.y).toBeGreaterThan(-0.01);
    expect(boom[0]!.pos.z).toBeLessThan(-10);
  });
  it('smoke leaves one cloud that lasts 15 seconds', () => {
    const s = setup();
    s.ticks(1, { grenade: 'smoke', pitch: lob });
    s.ticks(100); // the 1.6 s fuse runs out
    expect(s.match.snapshot().smokes).toHaveLength(1);
    s.ticks(890);
    expect(s.match.snapshot().smokes).toHaveLength(1);
    s.ticks(20);
    expect(s.match.snapshot().smokes).toHaveLength(0);
  });
  it('a line through smoke is hidden, and one passing beside it is not', () => {
    const clouds = [{ pos: { x: 0, y: 1, z: -10 }, radius: 5 }];
    expect(throughSmoke({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: -20 }, clouds)).toBe(true);
    expect(throughSmoke({ x: 6, y: 1, z: 0 }, { x: 6, y: 1, z: -20 }, clouds)).toBe(false);
  });
  it('gives three of each, and no more throws after the third', () => {
    const s = setup();
    expect(s.player('a').grenades).toEqual({ frag: 3, flash: 3, smoke: 2 });
    s.ticks(400, { grenade: 'frag', pitch: lob });
    expect(s.events.filter((e) => e.type === 'throw')).toHaveLength(3);
    expect(s.player('a').grenades).toEqual({ frag: 0, flash: 3, smoke: 2 });
  });
  it('needs 2 seconds between throws, whichever grenade comes next', () => {
    const s = setup();
    const thrown = () => s.events.filter((e) => e.type === 'throw').length;
    s.ticks(1, { grenade: 'frag', pitch: lob });
    s.ticks(1, { grenade: 'flash', pitch: lob });
    s.ticks(112);
    s.ticks(1, { grenade: 'flash', pitch: lob });
    expect(thrown()).toBe(1);
    expect(s.player('a').grenades).toEqual({ frag: 2, flash: 3, smoke: 2 }); // a refused throw costs nothing
    expect(s.player('a').throwWait).toBeGreaterThan(0);
    s.ticks(8);
    expect(s.player('a').throwWait).toBe(0);
    s.ticks(1, { grenade: 'flash', pitch: lob });
    expect(thrown()).toBe(2);
  });
  it('damage grenade hurts players near it', () => {
    const s = setup();
    s.ticks(1, { grenade: 'frag', pitch: lob });
    s.ticks(200);
    expect(s.player('b').health).toBeLessThan(100);
  });
  it('a wall stops the blast', () => {
    const s = setup(walled, walledMover);
    s.ticks(1, { grenade: 'frag', pitch: 0 });
    s.ticks(200);
    expect(s.player('b').health).toBe(100);
  });
  it('flash blinds a player who is looking at it, and not one behind a wall', () => {
    const s = setup(walled, walledMover);
    s.ticks(1, { grenade: 'flash', pitch: -0.3 });
    s.ticks(150, { pitch: -0.3 });
    const flashed = s.events.flatMap((e) => (e.type === 'flash' ? [e.id] : []));
    expect(flashed).toEqual(['a']);
  });
});
