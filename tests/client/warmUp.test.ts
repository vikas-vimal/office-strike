import * as THREE from 'three';
import { expect, it } from 'vitest';
import { drawAll, rehearsal } from '../../src/client/scene/warmUp';

it('draws what is hidden, out of view or empty, and puts it all back', () => {
  const scene = new THREE.Scene();
  const hidden = new THREE.Mesh();
  hidden.visible = false;
  const empty = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 4);
  empty.count = 0;
  const light = new THREE.DirectionalLight();
  light.visible = false;
  scene.add(hidden, empty, light);
  let drawn: unknown[] = [];
  drawAll({ render: () => (drawn = [hidden.visible, hidden.frustumCulled, hidden.castShadow, empty.count, light.visible]) }, scene, new THREE.Camera());
  expect(drawn).toEqual([true, false, true, 1, false]);
  expect([hidden.visible, hidden.frustumCulled, hidden.castShadow, empty.count]).toEqual([false, true, false, 0]);
});

it('rehearses one of every kind, with ids the host never gives', () => {
  const snap = rehearsal({ grenades: ['frag', 'flash'], items: ['brick'], pickups: ['bazooka'] }, { x: 0, y: 0, z: 0 });
  expect(snap.grenades.map((g) => g.kind)).toEqual(['frag', 'flash']);
  expect(snap.thrown[0]).toMatchObject({ kind: 'brick', lying: true });
  expect(snap.bags).toHaveLength(1);
  expect([...snap.grenades, ...snap.thrown, ...snap.bags, ...snap.pickups!].every((o) => o.id < 0)).toBe(true);
});
