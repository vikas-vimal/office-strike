import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createLandingMark } from '../../src/client/scene/landingMark';
import type { Aim } from '../../src/core/grenades';
import type { Vec3 } from '../../src/core/types';

const UP = { x: 0, y: 1, z: 0 };
const eye = { x: 0, y: 1.6, z: 0 };
/** an aimed throw whose arc ends at `spot`; the flight before it does not matter to the mark */
const aim = (spot: Vec3, face: Vec3 | null = UP): Aim => ({ flight: [eye, spot], face });
const onFloor = (metres: number) => aim({ x: 0, y: 0.02, z: -metres });

function setup() {
  const scene = new THREE.Scene();
  const mark = createLandingMark(scene);
  const shown = () => scene.children.filter((o) => o.visible);
  /** every corner of what can be seen of the mark, in the world */
  const corners = () => {
    const found: THREE.Vector3[] = [];
    scene.updateMatrixWorld(true);
    shown()[0]?.traverseVisible((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const places = o.geometry.getAttribute('position');
      for (let i = 0; i < places.count; i++) found.push(new THREE.Vector3().fromBufferAttribute(places, i).applyMatrix4(o.matrixWorld));
    });
    return found;
  };
  /** how far the mark reaches off its surface, and along it */
  const size = (spot: Vec3, face: Vec3) => {
    const n = new THREE.Vector3(face.x, face.y, face.z);
    const off = corners().map((c) => c.sub(new THREE.Vector3(spot.x, spot.y, spot.z)));
    const heights = off.map((c) => c.dot(n));
    return {
      low: Math.min(...heights),
      high: Math.max(...heights),
      radius: Math.max(...off.map((c) => c.addScaledVector(n, -c.dot(n)).length())),
    };
  };
  /** which way the flat circle faces: the side of it that is towards the eye */
  const facing = (spot: Vec3) => {
    const points = corners();
    const middle = points.reduce((sum, c) => sum.add(c), new THREE.Vector3()).divideScalar(points.length);
    const off = points.map((c) => c.clone().sub(middle));
    const a = off.reduce((far, c) => (c.length() > far.length() ? c : far));
    const b = off.map((c) => new THREE.Vector3().crossVectors(a, c)).reduce((big, c) => (c.length() > big.length() ? c : big));
    const toEye = new THREE.Vector3(eye.x - spot.x, eye.y - spot.y, eye.z - spot.z).normalize();
    b.normalize();
    if (b.dot(toEye) < 0) b.negate();
    return { normal: b, roundness: b.dot(toEye), off: middle.distanceTo(new THREE.Vector3(spot.x, spot.y, spot.z)), flatness: Math.max(...off.map((c) => Math.abs(c.dot(b)))) };
  };
  return { mark, shown, corners, size, facing, scene };
}

describe('the circle where a throw lands', () => {
  it('shows one mark while a throw is aimed, and nothing otherwise', () => {
    const { mark, shown } = setup();
    expect(shown()).toHaveLength(0);
    mark.show(onFloor(15), eye);
    expect(shown()).toHaveLength(1);
    mark.show(null, eye);
    expect(shown()).toHaveLength(0);
  });

  it('lies flat on the floor, exactly where the arc ends', () => {
    const { mark, size } = setup();
    const toss = onFloor(2.5); // near enough to look well down on it
    mark.show(toss, eye);
    const { low, radius } = size(toss.flight.at(-1)!, UP);
    expect(low).toBeGreaterThan(0); // clear of the floor
    expect(low).toBeLessThan(0.1);
    expect(radius).toBeGreaterThan(0.4);
  });

  it('sits against a wall when the arc ends on one', () => {
    const { mark, size } = setup();
    const face = { x: 0, y: 0, z: 1 };
    const spot = { x: 2, y: 3, z: -10 };
    mark.show(aim(spot, face), eye);
    const { low, high, radius } = size(spot, face);
    expect(low).toBeGreaterThan(0);
    expect(low).toBeLessThan(0.1);
    expect(radius).toBeGreaterThan(0.4);
    expect(high).toBeLessThan(radius); // flat against it, not standing out like a post
  });

  it.each([8, 15, 30, 45])('lies flat on the surface, and is as wide to the eye, %i m away', (metres) => {
    const { mark, size, facing } = setup();
    const toss = onFloor(metres);
    mark.show(toss, eye);
    const spot = toss.flight.at(-1)!;
    const { radius } = size(spot, UP);
    expect(radius / metres).toBeGreaterThan(0.038); // as wide to the eye far away as near
    expect(radius).toBeLessThan(3);
    const { normal, off, flatness } = facing(spot);
    expect(normal.y).toBeCloseTo(1, 4); // the surface says which way it faces, not the eye
    expect(off).toBeLessThan(0.1);
    expect(flatness).toBeLessThan(0.01); // one flat circle: nothing stands up from it
  });

  it('faces the thrower when the grenade goes off in the air', () => {
    const { mark, size } = setup();
    const spot = { x: 0, y: 11.6, z: -10 };
    mark.show(aim(spot, null), eye);
    const toEye = new THREE.Vector3(eye.x - spot.x, eye.y - spot.y, eye.z - spot.z).normalize();
    const { low, high, radius } = size(spot, toEye);
    expect(radius).toBeGreaterThan(0.4);
    expect(high - low).toBeLessThan(0.05);
  });

  it('is solid where it can be seen, and only faint where something is in front of it', () => {
    const { mark, shown } = setup();
    mark.show(onFloor(15), eye);
    const materials: THREE.MeshBasicMaterial[] = [];
    shown()[0]!.traverse((o) => {
      if (o instanceof THREE.Mesh) materials.push(o.material as THREE.MeshBasicMaterial);
    });
    expect(materials).toHaveLength(2);
    const [solid, ghost] = materials as [THREE.MeshBasicMaterial, THREE.MeshBasicMaterial];
    expect([solid.depthTest, solid.depthFunc, solid.opacity]).toEqual([true, THREE.LessEqualDepth, 1]);
    expect([ghost.depthTest, ghost.depthFunc]).toEqual([true, THREE.GreaterDepth]); // draws only what is hidden
    expect(ghost.opacity).toBeLessThan(0.35);
    for (const m of materials) expect(m.depthWrite).toBe(false);
  });
});
