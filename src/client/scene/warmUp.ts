/**
 * A shader is built the first time its kind of thing is drawn, which stops the picture for up to half a
 * second, and is thrown away when the last material using it goes. So before the first frame of a match
 * everything it can show is drawn once. `tests/e2e/smooth.spec.ts` fails if something is missed.
 */
import * as THREE from 'three';
import type { Snapshot, Vec3 } from '../../core/types';
import { SHADOW_LAYER } from './shadowKeeper';

/**
 * Draws a scene with nothing left out: what is hidden, out of view or has no copies yet is drawn too,
 * and casts its shadow. Everything is put back afterwards.
 */
export function drawAll(renderer: Pick<THREE.WebGLRenderer, 'render'>, scene: THREE.Scene, camera: THREE.Camera): void {
  const back: (() => void)[] = [];
  scene.traverse((o) => {
    if ((o as THREE.Light).isLight) return; // one light more or less is another shader
    const { visible, frustumCulled, castShadow } = o;
    o.visible = o.castShadow = true; // a shadow has a shader of its own
    o.frustumCulled = false;
    back.push(() => Object.assign(o, { visible, frustumCulled, castShadow }));
    if (o instanceof THREE.InstancedMesh && o.count === 0) {
      o.count = 1;
      back.push(() => (o.count = 0));
    }
  });
  renderer.render(scene, camera);
  for (const undo of back) undo();
}

/**
 * three.js casts all shadows with one material, and builds a shader for whatever picture and side it has
 * when the kind of mesh changes. Which ones a match needs depends on the order things are drawn in, so all
 * are built: a change of kind between each pair of neighbours here forces it. They are only drawn as shadows.
 */
export function shadowSamples(): THREE.Object3D[] {
  const map = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  map.needsUpdate = true;
  const shape = new THREE.BoxGeometry(0.01, 0.01, 0.01);
  const skinned = shape.clone();
  const corners = skinned.getAttribute('position').count;
  skinned.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(corners * 4), 4));
  skinned.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Float32Array.from({ length: corners * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4));
  const kinds = [
    (material: THREE.Material) => new THREE.Mesh(shape, material),
    (material: THREE.Material) => new THREE.InstancedMesh(shape, material, 1),
    (material: THREE.Material) => {
      const mesh = new THREE.SkinnedMesh(skinned, material);
      const bone = new THREE.Bone();
      mesh.add(bone);
      mesh.bind(new THREE.Skeleton([bone]));
      return mesh;
    },
  ];
  const out: THREE.Object3D[] = [kinds[1]!(new THREE.MeshBasicMaterial())];
  for (const picture of [null, map]) {
    for (const side of [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide]) {
      const material = new THREE.MeshBasicMaterial({ map: picture, side });
      out.push(...kinds.map((kind) => kind(material)));
    }
  }
  for (const o of out) o.layers.set(SHADOW_LAYER);
  return out;
}

export type Props = Pick<Snapshot, 'grenades' | 'thrown' | 'bags' | 'pickups'>;

/** one of every kind of thing a snapshot can put on the map, for the renderer to show and take away again */
export function rehearsal(kinds: { grenades: string[]; items: string[]; pickups: string[] }, at: Vec3): Props {
  // ids the host never gives, so nothing real is mistaken for these
  const one = (list: string[]) => list.map((kind, i) => ({ id: -1 - i, kind, pos: at }));
  return {
    grenades: one(kinds.grenades),
    thrown: one(kinds.items).map((item) => ({ ...item, lying: true })),
    bags: [{ id: -1, pos: at }],
    pickups: one(kinds.pickups),
  };
}

export const NOTHING: Props = { grenades: [], thrown: [], bags: [], pickups: [] };
