import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { headSpot, screenSpot } from '../../src/client/ui/nameTag';

function camera(fov = 78) {
  const c = new THREE.PerspectiveCamera(fov, 2, 0.08, 1200);
  c.position.set(0, 1.6, 0);
  c.updateMatrixWorld();
  return c;
}

describe('where the name is drawn', () => {
  it('is above the head, lower for a crouched player', () => {
    const feet = { x: 0, y: 2, z: -10 };
    expect(headSpot(feet, false).y).toBeGreaterThan(2 + 1.8);
    expect(headSpot(feet, true).y).toBeCloseTo(headSpot(feet, false).y - 0.6);
  });
  it('sits just above the body of a prone player, lower than a crouched one', () => {
    const feet = { x: 0, y: 2, z: -10 };
    expect(headSpot(feet, false, true).y).toBeCloseTo(2 + 0.7 + 0.25);
    expect(headSpot(feet, false, true).y).toBeLessThan(headSpot(feet, true).y);
  });
  it('is in the middle of the screen for a point straight ahead', () => {
    expect(screenSpot(camera(), { x: 0, y: 1.6, z: -10 }, 1000, 500)).toEqual({ x: 500, y: 250 });
  });
  it('follows the zoom of the scope', () => {
    const head = { x: 0, y: 3, z: -100 };
    expect(screenSpot(camera(18), head, 1000, 500)!.y).toBeLessThan(screenSpot(camera(), head, 1000, 500)!.y);
  });
  it('stays on screen when the head is above the view', () => {
    expect(screenSpot(camera(), { x: 0, y: 30, z: -5 }, 1000, 500)!.y).toBeGreaterThan(0);
  });
  it('is not drawn for a point behind', () => {
    expect(screenSpot(camera(), { x: 0, y: 1.6, z: 10 }, 1000, 500)).toBeNull();
  });
});
