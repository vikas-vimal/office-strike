/** Smoke clouds: a bunch of soft round sprites for each cloud in the snapshot, drawn in code. */
import * as THREE from 'three';
import type { Cloud } from '../../core/smoke';

const THICKEN_S = 0.8;
const THIN_S = 2.5;
const SHADES = [0xc6c9cc, 0xb4b8bb];

/** solid in the middle, so that a full cloud cannot be seen through */
function round(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.5, 'rgba(255,255,255,1)');
  r.addColorStop(0.75, 'rgba(255,255,255,0.55)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function createSmoke(scene: THREE.Scene, high: boolean) {
  const map = round();
  const count = high ? 28 : 12;
  const clouds = new Map<number, { root: THREE.Group; materials: THREE.SpriteMaterial[]; born: number }>();

  function make({ pos, radius }: Cloud) {
    const root = new THREE.Group();
    root.position.set(pos.x, pos.y, pos.z);
    const materials = SHADES.map((color) => new THREE.SpriteMaterial({ map, color, depthWrite: false }));
    for (let i = 0; i < count; i++) {
      const puff = new THREE.Sprite(materials[i % materials.length]);
      // the first is a big one in the middle; the rest spiral out evenly round it, flatter than they are wide
      const out = radius * 0.6 * Math.cbrt(i / (count - 1));
      const up = i && 1 - (2 * (i - 0.5)) / (count - 1);
      const flat = Math.sqrt(1 - up * up);
      puff.userData.at = new THREE.Vector3(Math.cos(i * 2.4) * flat * out, up * out * 0.5, Math.sin(i * 2.4) * flat * out);
      puff.scale.setScalar(radius * (i === 0 ? 1.6 : high ? 1.1 : 1.35));
      root.add(puff);
    }
    scene.add(root);
    return { root, materials, born: performance.now() / 1000 };
  }

  function remove(id: number): void {
    const cloud = clouds.get(id)!;
    scene.remove(cloud.root);
    cloud.materials.forEach((m) => m.dispose());
    clouds.delete(id);
  }

  return {
    sync(list: Cloud[]): void {
      const now = performance.now() / 1000;
      for (const item of list) {
        let cloud = clouds.get(item.id);
        if (!cloud) clouds.set(item.id, (cloud = make(item)));
        const thick = Math.max(0, Math.min(1, (now - cloud.born) / THICKEN_S, item.left / THIN_S));
        for (const material of cloud.materials) material.opacity = thick;
        cloud.root.children.forEach((puff, i) => {
          puff.position.copy(puff.userData.at as THREE.Vector3);
          if (i) puff.position.add({ x: Math.sin(now * 0.4 + i) * 0.3, y: Math.sin(now * 0.3 + i * 2) * 0.15, z: Math.cos(now * 0.35 + i) * 0.3 } as THREE.Vector3);
        });
      }
      for (const id of [...clouds.keys()]) if (!list.some((c) => c.id === id)) remove(id);
    },
    dispose(): void {
      for (const id of [...clouds.keys()]) remove(id);
      map.dispose();
    },
  };
}
