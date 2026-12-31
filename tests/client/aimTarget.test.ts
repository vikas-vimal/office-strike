import { describe, expect, it } from 'vitest';
import { createAimTarget } from '../../src/client/aimTarget';
import { aimDir } from '../../src/core/aim';
import { createBoxIndex } from '../../src/core/boxIndex';
import type { Box, PlayerSnapshot, Vec3 } from '../../src/core/types';

const player = (id: string, x: number, z: number, over: Partial<PlayerSnapshot> = {}) =>
  ({ id, name: id, alive: true, crouched: false, pos: { x, y: 0, z }, ...over }) as PlayerSnapshot;
const eye: Vec3 = { x: 0, y: 1.6, z: 0 };
const ahead = aimDir({ yaw: 0, pitch: -0.02 });
const wall = (height: number): Box => ({ center: { x: 0, y: height / 2, z: -5 }, size: { x: 4, y: height, z: 0.4 } });
const target = (boxes: Box[] = []) => createAimTarget(createBoxIndex(boxes));

describe('whom the crosshair is on', () => {
  it('is the player in front, and nobody when aiming past them', () => {
    const aim = target();
    expect(aim(eye, ahead, [player('a', 0, -10)], 'me', 0)?.id).toBe('a');
    expect(target()(eye, ahead, [player('a', 3, -10)], 'me', 0)).toBeNull();
  });
  it('works at sniper range', () => {
    expect(target()(eye, aimDir({ yaw: 0, pitch: -0.004 }), [player('a', 0, -150)], 'me', 0)?.id).toBe('a');
  });
  it('is the nearest of two in a line', () => {
    expect(target()(eye, ahead, [player('far', 0, -20), player('near', 0, -10)], 'me', 0)?.id).toBe('near');
  });
  it('never shows through a wall', () => {
    expect(target([wall(3)])(eye, ahead, [player('a', 0, -10)], 'me', 0)).toBeNull();
  });
  it('shows a player whose head is over low cover', () => {
    expect(target([wall(1.2)])(eye, ahead, [player('a', 0, -10)], 'me', 0)?.id).toBe('a');
  });
  it('never shows through smoke', () => {
    const aim = target();
    expect(aim(eye, ahead, [player('a', 0, -10)], 'me', 0)?.id).toBe('a');
    expect(aim(eye, ahead, [player('a', 0, -10)], 'me', 50, [{ pos: { x: 0, y: 1, z: -5 }, radius: 2 }])).toBeNull();
  });
  it('ignores me and the dead', () => {
    expect(target()(eye, ahead, [player('me', 0, -10), player('gone', 0, -12, { alive: false })], 'me', 0)).toBeNull();
  });
  it('holds the name for a moment when the crosshair slips off a player still in sight', () => {
    const aim = target();
    aim(eye, ahead, [player('a', 0, -10)], 'me', 0);
    expect(aim(eye, ahead, [player('a', 1, -10)], 'me', 200)?.id).toBe('a');
    expect(aim(eye, ahead, [player('a', 1, -10)], 'me', 400)).toBeNull();
  });
  it('drops the name at once when they go behind a wall', () => {
    const aim = target([{ center: { x: 4, y: 2, z: -5 }, size: { x: 4, y: 4, z: 0.4 } }]);
    aim(eye, ahead, [player('a', 0, -10)], 'me', 0);
    expect(aim(eye, ahead, [player('a', 8, -10)], 'me', 50)).toBeNull();
  });
});
