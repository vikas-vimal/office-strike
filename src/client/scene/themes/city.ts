import * as THREE from 'three';
import { blockMaker } from './blocks';
import type { Look } from '../look';
import type { Scenery, Theme } from './types';

/** Dead towers draped in green beyond the wall. */
function scenery(half: number, look: Look): Scenery {
  const group = new THREE.Group();
  const block = blockMaker(group);
  const earth = new THREE.PlaneGeometry(half * 6, half * 6).rotateX(-Math.PI / 2);
  const uv = earth.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * half * 6) / 5, (uv.getY(i) * half * 6) / 5);
  const soil = new THREE.Mesh(earth, look.material('grass', { color: 0x9aa884 }));
  soil.position.y = -1.1;
  group.add(soil);
  const stone = [0x6f7478, 0x83796c, 0x5f6b66, 0x8b8f86];
  for (let i = 0; i < 46; i++) {
    const angle = (i / 46) * Math.PI * 2;
    const r = half + 45 + ((i * 53) % 90);
    const x = Math.sin(angle) * r;
    const z = Math.cos(angle) * r;
    const h = 18 + ((i * 29) % 55);
    const w = 12 + ((i * 7) % 10);
    block(w, h, w, x, h / 2 - 1, z, stone[i % stone.length]!, true);
    block(w * 0.6, h * 0.18, w * 0.5, x + 2, h + h * 0.08, z, stone[(i + 1) % stone.length]!, true); // broken top
    for (let k = 0; k < 4; k++) block(w * 0.45, 3 + ((i + k) % 5), w + 0.4, x + ((k % 3) - 1) * w * 0.3, h * (0.15 + 0.22 * k), z, 0x46553a);
  }
  return { object: group };
}

export const cityTheme: Theme = {
  sky: 'overcast',
  skyLight: { backdrop: 0.8, bounce: 0.9 },
  sun: { color: 0xdfe6ea, strength: 1.1 },
  fog: { color: 0x9ba8a6, near: 60, far: 420 },
  weather: 'rain',
  grade: { saturation: 0.88, contrast: 1.1, tint: [0.95, 1.01, 1.02] },
  puddles: ['street'],
  scenery,
};
