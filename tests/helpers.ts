import type { InputCmd, MapDef } from '../src/core/types';

export const flatMap: MapDef = {
  id: 'flat',
  boxes: [{ center: { x: 0, y: -0.5, z: 0 }, size: { x: 1000, y: 1, z: 1000 } }],
  spawns: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -20 }, { x: 0, y: 0, z: 15 }],
};

export const cmd = (over: Partial<InputCmd> = {}): InputCmd => ({
  seq: 1, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, sprint: false, crouch: false, prone: false, fire: false, aim: false, reload: false, slot: 0, item: '', toss: false, grenade: '', use: false, jump: false, viewTimeMs: 0, ...over,
});
