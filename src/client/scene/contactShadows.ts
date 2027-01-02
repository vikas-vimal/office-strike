/**
 * The soft dark patch where an object meets the floor, which the sun's shadow alone does not give. All of
 * them are one draw, placed once: they cost next to nothing.
 */
import * as THREE from 'three';
import type { Prop } from '../../core/types';
import type { Part } from './lod';

/** how far the patch reaches past the object, against its own size */
const SPREAD = 1.25;

function patchPicture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  // a rounded square: flat in the middle, fading to nothing at the edge
  const edge = (v: number) => Math.max(0, Math.abs((v + 0.5) / size - 0.5) * 2 - 0.55) / 0.45;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const out = Math.min(1, Math.hypot(edge(x), edge(y)));
      data[(y * size + x) * 4 + 3] = Math.round((1 - out * out * (3 - 2 * out)) * 255);
    }
  }
  const t = new THREE.DataTexture(data, size, size);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function footprint(parts: Part[]): THREE.Box3 {
  const box = new THREE.Box3();
  for (const part of parts) {
    part.levels[0]!.computeBoundingBox();
    box.union(part.levels[0]!.boundingBox!.clone().applyMatrix4(part.matrix));
  }
  return box;
}

export function buildContactShadows(props: Prop[], models: Map<string, Part[]>): THREE.Object3D {
  if (!props.length) return new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ color: 0x000000, map: patchPicture(), transparent: true, opacity: 0.68, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material, props.length);
  const boxes = new Map([...models].map(([id, parts]) => [id, footprint(parts)]));
  const place = new THREE.Matrix4();
  const local = new THREE.Matrix4();
  for (const [i, p] of props.entries()) {
    const box = boxes.get(p.model)!;
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    place.makeRotationY((p.turn * Math.PI) / 2).setPosition(p.pos.x, p.pos.y, p.pos.z);
    local.makeScale(size.x * SPREAD, 1, size.z * SPREAD).setPosition(centre.x, box.min.y + 0.015, centre.z);
    mesh.setMatrixAt(i, place.clone().multiply(local));
  }
  mesh.computeBoundingSphere();
  return mesh;
}
