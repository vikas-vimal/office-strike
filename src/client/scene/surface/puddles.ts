/**
 * Rain puddles: dark, flat, mirror-like patches on open ground, which show the sky the scene is already lit
 * by. Nothing is drawn twice. A picture of the map seen from above keeps them from under roofs and floors.
 */
import * as THREE from 'three';
import type { Box } from '../../../core/types';
import { noiseTexture } from './noise';
import { patchMaterial, worldAt } from './patch';

const SIZE = 256;
/** a box whose underside is higher than this is a roof */
const ROOF_M = 2;

/** 255 where the sky is open, 0 under something; covers -half..half both ways */
export function openSky(boxes: Box[], half: number): Uint8Array {
  const data = new Uint8Array(SIZE * SIZE).fill(255);
  const cell = (v: number) => Math.max(0, Math.min(SIZE - 1, Math.floor(((v + half) / (half * 2)) * SIZE)));
  for (const { center, size } of boxes) {
    if (center.y - size.y / 2 < ROOF_M) continue;
    for (let z = cell(center.z - size.z / 2); z <= cell(center.z + size.z / 2); z++) {
      data.fill(0, z * SIZE + cell(center.x - size.x / 2), z * SIZE + cell(center.x + size.x / 2) + 1);
    }
  }
  return data;
}

export function createPuddles(boxes: Box[], half: number): (material: THREE.Material) => void {
  const open = new THREE.DataTexture(openSky(boxes, half), SIZE, SIZE, THREE.RedFormat);
  open.magFilter = open.minFilter = THREE.LinearFilter;
  open.needsUpdate = true;
  return (material) => patchMaterial(material, 'puddles', (shader) => {
    worldAt(shader);
    shader.uniforms.puddleNoise = { value: noiseTexture() };
    shader.uniforms.openSkyMap = { value: open };
    shader.uniforms.openSkyHalf = { value: half };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D puddleNoise;
        uniform sampler2D openSkyMap;
        uniform float openSkyHalf;
        float puddle;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        puddle = smoothstep(0.52, 0.58, texture2D(puddleNoise, vWorldAt.xz / 17.0).r)
          * texture2D(openSkyMap, vWorldAt.xz / (openSkyHalf * 2.0) + 0.5).r
          * step(0.5, vWorldUp) * step(vWorldAt.y, 0.2);
        diffuseColor.rgb *= 1.0 - 0.55 * puddle;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.04, puddle);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, puddle));`);
  });
}
