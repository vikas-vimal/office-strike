import { describe, expect, it } from 'vitest';
import { PLAY_MAPS } from '../../src/content/maps';
import { PLAYER_RADIUS } from '../../src/core/constants';
import { createMover, type Mover } from '../../src/core/movement';
import type { Body, Box, InputCmd, MapDef } from '../../src/core/types';
import { cmd, flatMap } from '../helpers';

const DT = 1 / 60;
const run = (m: Mover, ticks: number, input: Partial<InputCmd>, from: Body) => {
  let body = from;
  for (let i = 0; i < ticks; i++) body = m.step(body, cmd({ ...input, jump: i === 0 && !!input.jump }), DT);
  return body;
};
const at = (x: number, y: number, z: number): Body => ({ pos: { x, y, z }, velY: 0, crouched: false });
const box = (y0: number, y1: number, z: number, depth = 0.3, width = 1.4, x = 0): Box => ({
  kind: 'paint', center: { x, y: (y0 + y1) / 2, z }, size: { x: width, y: y1 - y0, z: depth },
});
/** a wall 1.5 m ahead (towards -z) with a window: sill at 1 m, lintel at 2.3 m */
const windowWall: Box[] = [box(0, 1, -1.5), box(2.3, 3, -1.5), box(0, 3, -1.5, 0.3, 2, -1.7), box(0, 3, -1.5, 0.3, 2, 1.7)];
const withBoxes = (...boxes: Box[]): MapDef => ({ ...flatMap, id: 'w', boxes: [...flatMap.boxes, ...boxes] });

describe('windows', () => {
  it.each([['square on', 0, 0], ['off centre', 0.3, 0], ['at a slant', 0, 0.3]])('a jump %s goes out through the window', async (_n, x, yaw) => {
    const mover = await createMover(withBoxes(...windowWall));
    const body = run(mover, 90, { jump: true, yaw }, at(x, 0, -0.7));
    expect(body.pos.z).toBeLessThan(-1.65 - PLAYER_RADIUS);
    expect(body.pos.y).toBeLessThan(0.1);
    expect(body.crouched).toBe(false);
  });

  it('keeps the body low while it passes under the lintel', async () => {
    const mover = await createMover(withBoxes(...windowWall));
    const half = run(mover, 20, { jump: true }, at(0, 0, -0.7));
    expect(half.climb).toBeTruthy();
    expect(half.crouched).toBe(true);
  });

  it('leaves the player crouched, and free to walk back, when something blocks the far side', async () => {
    const mover = await createMover(withBoxes(...windowWall, box(0, 3, -2.2)));
    const onSill = run(mover, 90, { jump: true }, at(0, 0, -0.7));
    expect(onSill.pos.y).toBeCloseTo(1, 1);
    expect(onSill.crouched).toBe(true);
    const hop = mover.step(onSill, cmd({ jump: true }), DT);
    expect(hop.pos.y).toBeGreaterThan(onSill.pos.y + 0.03); // never pinned: a jump still lifts the feet
    const back = run(mover, 90, { moveZ: -1 }, onSill);
    expect(back.pos.z).toBeGreaterThan(-1);
    expect(back.pos.y).toBeLessThan(0.1);
  });
});

/** every window of the play maps: a sill with a lintel right above it */
function windows(map: MapDef) {
  const top = (b: Box) => b.center.y + b.size.y / 2;
  const bottom = (b: Box) => b.center.y - b.size.y / 2;
  const columns = new Map<string, Box[]>();
  for (const b of map.boxes) {
    const key = `${b.center.x.toFixed(2)},${b.center.z.toFixed(2)},${b.size.x.toFixed(2)},${b.size.z.toFixed(2)}`;
    columns.set(key, [...(columns.get(key) ?? []), b]);
  }
  return [...columns.values()].flatMap((column) =>
    column
      .filter((sill) => !sill.hidden && sill.size.y >= 0.9 && sill.size.y <= 1.1 && Math.min(sill.size.x, sill.size.z) <= 0.3)
      .filter((sill) => column.some((l) => Math.abs(bottom(l) - top(sill) - 1.3) < 0.01))
      .map((sill) => ({ sill, floor: bottom(sill), alongX: sill.size.x > sill.size.z })),
  );
}

it('does not let a player who holds crouch jump', async () => {
  const mover = await createMover(flatMap);
  const low = run(mover, 5, { crouch: true }, at(0, 0, 0));
  expect(run(mover, 20, { jump: true, crouch: true }, low).pos.y).toBeLessThan(0.05);
});

describe.each(PLAY_MAPS.map((m) => [m.id, m] as const))('windows of %s', (_id, map) => {
  it('can each be jumped through from either side', async () => {
    const mover = await createMover(map);
    const all = windows(map);
    expect(all.length).toBeGreaterThan(10);
    const stuck: string[] = [];
    for (const { sill, floor, alongX } of all) {
      for (const side of [1, -1]) {
        const x = sill.center.x + (alongX ? 0 : side * 0.8);
        const z = sill.center.z + (alongX ? side * 0.8 : 0);
        const yaw = alongX ? (side > 0 ? 0 : Math.PI) : side > 0 ? Math.PI / 2 : -Math.PI / 2;
        const jumped = run(mover, 90, { jump: true, yaw }, at(x, floor, z));
        if (!jumped.climb && !jumped.crouched && Math.abs(jumped.pos.y - floor) < 0.1) continue; // no way up from here: furniture or open air
        const after = [0, Math.PI].map((turn) => run(mover, 90, { moveZ: 1, yaw: yaw + turn }, jumped));
        const moved = Math.max(...after.map((b) => Math.hypot(b.pos.x - jumped.pos.x, b.pos.z - jumped.pos.z)));
        if (moved < 0.5) stuck.push(`${x.toFixed(1)},${floor.toFixed(1)},${z.toFixed(1)}`);
      }
    }
    expect(stuck).toEqual([]);
  }, 60_000);
});
