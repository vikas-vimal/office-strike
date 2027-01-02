import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyFinish } from '../../src/client/scene/finish';
import { HEAT_SEC, heatAt } from '../../src/client/scene/post/frameFx';
import { noiseValues } from '../../src/client/scene/surface/noise';
import { patchMaterial } from '../../src/client/scene/surface/patch';
import { openSky } from '../../src/client/scene/surface/puddles';

describe('shader patches', () => {
  it('run in turn, and name each mix of them apart', () => {
    const a = new THREE.MeshStandardMaterial();
    const b = new THREE.MeshStandardMaterial();
    const ran: string[] = [];
    patchMaterial(a, 'one', () => ran.push('one'));
    patchMaterial(a, 'two', () => ran.push('two'));
    patchMaterial(b, 'one', () => ran.push('one'));
    a.onBeforeCompile({} as never, {} as never);
    expect(ran).toEqual(['one', 'two']);
    expect(a.customProgramCacheKey()).not.toBe(b.customProgramCacheKey());
  });
});

it('makes the same noise every time, with light and dark in it', () => {
  const values = noiseValues();
  expect(values).toEqual(noiseValues());
  expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(100);
});

it('keeps puddles from under a roof, and not from beside a wall', () => {
  const box = (y: number) => ({ center: { x: 5, y, z: 5 }, size: { x: 4, y: 0.4, z: 4 } });
  const covered = (data: Uint8Array) => data.filter((v) => v === 0).length;
  expect(covered(openSky([box(3)], 10))).toBeGreaterThan(0);
  expect(covered(openSky([box(0.2)], 10))).toBe(0);
});

it('fades the bazooka heat to nothing', () => {
  expect(heatAt(0)).toBe(1);
  expect(heatAt(HEAT_SEC / 2)).toBeGreaterThan(0);
  expect(heatAt(HEAT_SEC)).toBe(0);
  expect(heatAt(-1)).toBe(0);
});

it('changes the shine of a model only when told to', () => {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.65, metalness: 0.15 });
  const model = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), material));
  applyFinish(model, undefined);
  expect(material.roughness).toBe(0.65);
  applyFinish(model, { roughness: 0.3, metalness: 0.45 });
  expect([material.roughness, material.metalness]).toEqual([0.3, 0.45]);
});
