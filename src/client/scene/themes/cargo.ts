import * as THREE from 'three';
import { blockMaker } from './blocks';
import type { Scenery, Theme } from './types';
import { sea } from './water';

/** The ship's hull, the sea, harbour cranes and the bridge tower. */
function scenery(half: number): Scenery {
  const group = new THREE.Group();
  const block = blockMaker(group);
  block(half * 2 + 1, 9, half * 2 + 1, 0, -5.6, 0, 0x7a2a22);
  // painted walkway lines along the deck
  for (const x of [-7.6, 7.6]) block(0.22, 0.02, half * 2 - 8, x, 0.012, 0, 0xe3b113);
  for (let z = -half + 8; z < half - 8; z += 9) block(0.18, 0.02, 4, 0, 0.011, z, 0xd9dde0);
  // bridge windows
  for (const y of [6, 12, 18, 24]) for (let x = -12; x <= 12; x += 4) block(2.4, 2, 0.2, x, y, -half - 1.9, 0x2b4a66);
  const water = sea(-9);
  group.add(water.object);
  // bridge tower of the ship
  block(30, 26, 14, 0, 13, -half - 9, 0xe8ecee);
  block(36, 4, 16, 0, 28, -half - 9, 0x22303c);
  block(3, 14, 3, 8, 37, -half - 9, 0xc0392b);
  for (const side of [-1, 1]) {
    for (const z of [-110, -30, 60, 140]) {
      const x = side * (half + 70);
      for (const dz of [-9, 9]) block(3, 60, 3, x, 21, z + dz, 0xd9822b);
      block(70, 4, 6, x - side * 18, 52, z, 0xd9822b);
      block(8, 6, 8, x - side * 40, 47, z, 0x2c3e50);
    }
  }
  return { object: group, update: water.update };
}

export const cargoTheme: Theme = {
  sky: 'day',
  skyLight: { backdrop: 0.85, bounce: 0.7 },
  sun: { color: 0xfff1d6, strength: 2.6 },
  fill: { color: 0xdbe4ee, strength: 1.7 },
  fog: { color: 0xb7cbdc, near: 200, far: 800 },
  weather: 'clear',
  grade: { saturation: 1.08, contrast: 1.07, tint: [0.98, 1, 1.03] },
  scenery,
};
