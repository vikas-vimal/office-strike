import * as THREE from 'three';
import { blockMaker } from './blocks';
import type { Look } from '../look';
import type { Scenery, Theme } from './types';

/** Bare soil and a skyline of unfinished towers around the hoarding. */
function scenery(half: number, look: Look): Scenery {
  const group = new THREE.Group();
  const block = blockMaker(group);
  const earth = new THREE.PlaneGeometry(half * 6, half * 6).rotateX(-Math.PI / 2);
  const uv = earth.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * half * 6) / 5, (uv.getY(i) * half * 6) / 5);
  const soil = new THREE.Mesh(earth, look.material('soil', { color: 0xa39683 }));
  soil.position.y = -1.1;
  group.add(soil);
  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2;
    const r = half + 60 + ((i * 37) % 70);
    const x = Math.sin(angle) * r;
    const z = Math.cos(angle) * r;
    const floors = 4 + ((i * 13) % 9);
    for (let f = 0; f < floors; f++) {
      block(22, 0.6, 18, x, f * 4 + 4, z, 0x9d9a93);
      for (const dx of [-10, 10]) for (const dz of [-8, 8]) block(1, 4, 1, x + dx, f * 4 + 2, z + dz, 0x86837c);
    }
    if (i % 4 === 0) {
      block(1.6, floors * 4 + 30, 1.6, x + 16, (floors * 4 + 30) / 2, z, 0xe0a21b);
      block(36, 1.2, 1.2, x + 2, floors * 4 + 30, z, 0xe0a21b);
    }
  }
  return { object: group };
}

export const constructionTheme: Theme = {
  sky: 'afternoon',
  skyLight: { backdrop: 0.9, bounce: 0.75 },
  sun: { color: 0xffd9a0, strength: 3 },
  fill: { color: 0xf0e2cc, strength: 1.7 },
  fog: { color: 0xd4bd98, near: 120, far: 600 },
  weather: 'dust',
  grade: { saturation: 1.02, contrast: 1.07, tint: [1.04, 1, 0.94] },
  scenery,
};
