import { beforeAll, expect, it } from 'vitest';
import { bodyNow } from '../../src/client/motion';
import { TICK_HZ } from '../../src/core/constants';
import { createLoop } from '../../src/core/loop';
import { createMover, type Mover } from '../../src/core/movement';
import type { Body } from '../../src/core/types';
import { cmd, flatMap } from '../helpers';

const run = cmd({ moveZ: 1, sprint: true });
let mover: Mover;
beforeAll(async () => { mover = await createMover(flatMap); });

/** how far the view moves from one frame to the next, when the clock that steps the game is not quite even */
function steps(fps: number, shown: (body: Body, ahead: number) => Body): number[] {
  let body: Body = { pos: { x: 0, y: 0, z: 0 }, velY: 0, crouched: false };
  const loop = createLoop(TICK_HZ, (dt) => { body = mover.step(body, run, dt); });
  const seen: number[] = [];
  let ticked = 0;
  let nextTick = 0;
  for (let frame = 1; frame <= 120; frame++) {
    const now = frame / fps;
    for (; nextTick <= now; nextTick += (nextTick * 1000) % 3 < 1 ? 0.011 : 0.0083) {
      loop.advance(nextTick - ticked);
      ticked = nextTick;
    }
    seen.push(shown(body, loop.pending() + (now - ticked)).pos.z);
  }
  return seen.slice(1).map((z, i) => seen[i]! - z).slice(10);
}

it('moves the view the same distance every frame, on screens faster than the game steps', () => {
  for (const fps of [60, 120, 144]) {
    // the movement itself is uneven by up to a centimetre on a floor; without the carry-over a frame is 7 to 15 cm out
    for (const step of steps(fps, (body, ahead) => bodyNow(mover, body, run, ahead))) expect(Math.abs(step - 9 / fps)).toBeLessThan(0.012);
  }
});

it('shows the body as it is with nothing to carry it on', () => {
  const body: Body = { pos: { x: 1, y: 0, z: 2 }, velY: 0, crouched: false };
  expect(bodyNow(mover, body, undefined, 0.01)).toBe(body);
  expect(bodyNow(mover, body, run, 0)).toBe(body);
});

it('never runs far ahead of a late clock', () => {
  const body: Body = { pos: { x: 0, y: 0, z: 0 }, velY: 0, crouched: false };
  expect(-bodyNow(mover, body, run, 5).pos.z).toBeLessThanOrEqual((9 * 2) / TICK_HZ + 1e-3);
});
