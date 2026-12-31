import { beforeAll, describe, expect, it } from 'vitest';
import { createMover, type Mover } from '../../src/core/movement';
import type { Body, InputCmd, MapDef } from '../../src/core/types';
import { cmd, flatMap } from '../helpers';

let mover: Mover;
beforeAll(async () => { mover = await createMover(flatMap); });

const run = (m: Mover, c: InputCmd, from: Body = { pos: { x: 0, y: 0, z: 0 }, velY: 0, crouched: false }) => {
  let b = from;
  for (let i = 0; i < 60; i++) b = m.step(b, c, 1 / 60);
  return b;
};

describe('movement', () => {
  it.each([
    ['walk', {}, 3],
    ['sprint', { sprint: true }, 9],
    ['crouch', { crouch: true }, 1.5],
  ])('%s speed', (_n, extra, metres) => {
    expect(-run(mover, cmd({ moveZ: 1, ...extra })).pos.z).toBeCloseTo(metres, 1);
  });
  it.each([
    ['fires', { fire: true }, 9],
    ['aims', { aim: true }, 3.6],
    ['aims and fires', { aim: true, fire: true }, 3.6],
  ])('speed of a sprinter who %s', (_n, extra, metres) => {
    expect(-run(mover, cmd({ moveZ: 1, sprint: true, ...extra })).pos.z).toBeCloseTo(metres, 1);
  });
  it('slows only a sprint: walking while firing and aiming is as fast as before', () => {
    expect(-run(mover, cmd({ moveZ: 1, fire: true, aim: true })).pos.z).toBeCloseTo(3, 1);
  });
  it('does not sprint backwards', () => {
    expect(run(mover, cmd({ moveZ: -1, sprint: true })).pos.z).toBeCloseTo(3, 1);
  });
  it('is not faster on the diagonal', () => {
    const p = run(mover, cmd({ moveZ: 1, moveX: 1 })).pos;
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(3, 1);
  });
  it('lands on the floor and stays', () => {
    const b = run(mover, cmd({}), { pos: { x: 0, y: 3, z: 0 }, velY: 0, crouched: false });
    expect(b.pos.y).toBeGreaterThan(-0.05);
    expect(b.pos.y).toBeLessThan(0.1);
  });
  it('cannot leave the arena, even sprint-jumping off a container beside the edge', async () => {
    const arena: MapDef = {
      ...flatMap,
      boxes: [
        { center: { x: 0, y: -0.5, z: 0 }, size: { x: 40, y: 1, z: 40 } },
        { kind: 'rail', center: { x: 0, y: 0.85, z: -20 }, size: { x: 40, y: 1.7, z: 0.4 } },
        { kind: 'container', center: { x: 0, y: 1.3, z: -15 }, size: { x: 6, y: 2.6, z: 4 } },
      ],
    };
    const m = await createMover(arena);
    let body: Body = { pos: { x: 0, y: 2.6, z: -13.5 }, velY: 0, crouched: false };
    for (let i = 0; i < 240; i++) body = m.step(body, cmd({ moveZ: 1, sprint: true, jump: i === 12 }), 1 / 60);
    expect(body.pos.z).toBeGreaterThanOrEqual(-20);
    expect(body.pos.y).toBeGreaterThan(-0.1);
  });
  it('crawls while prone', () => {
    const b = run(mover, cmd({ moveZ: 1, prone: true }));
    expect(-b.pos.z).toBeCloseTo(0.8, 1);
    expect([b.prone, b.crouched]).toEqual([true, false]);
  });
  it('stays prone under a low box until clear of it', async () => {
    const low: MapDef = { ...flatMap, boxes: [...flatMap.boxes, { center: { x: 0, y: 1.5, z: 0 }, size: { x: 4, y: 1, z: 2 } }] };
    const m = await createMover(low);
    let b = run(m, cmd({}), { pos: { x: 0, y: 0, z: 0 }, velY: 0, crouched: false, prone: true });
    expect(b.prone).toBe(true);
    for (let i = 0; i < 3; i++) b = run(m, cmd({ moveZ: 1 }), b);
    expect([b.prone, b.crouched]).toEqual([false, false]);
  });
  it('is stopped by a wall', async () => {
    const walled: MapDef = { ...flatMap, boxes: [...flatMap.boxes, { center: { x: 0, y: 1.5, z: -2 }, size: { x: 4, y: 3, z: 0.5 } }] };
    const b = run(await createMover(walled), cmd({ moveZ: 1 }));
    expect(b.pos.z).toBeGreaterThan(-1.5);
  });
});
