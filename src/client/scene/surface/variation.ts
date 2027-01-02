/**
 * Uneven dirt and shine over a surface, from noise placed by where it is in the world, so a picture that
 * repeats every few metres no longer looks repeated. Two texture reads a point.
 */
import type * as THREE from 'three';
import { noiseTexture } from './noise';
import { patchMaterial, worldAt } from './patch';

export function surfaceVariation<T extends THREE.Material>(material: T): T {
  patchMaterial(material, 'variation', (shader) => {
    worldAt(shader);
    shader.uniforms.grainMap = { value: noiseTexture() };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D grainMap;
        float grainBig;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 grainAt = abs(vWorldUp) > 0.5 ? vWorldAt.xz : vec2(vWorldAt.x + vWorldAt.z, vWorldAt.y);
        grainBig = texture2D(grainMap, grainAt / 23.0).r;
        float grainSmall = texture2D(grainMap, grainAt / 5.3).r;
        diffuseColor.rgb *= 0.46 + 0.72 * grainBig + 0.36 * grainSmall;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor * (0.75 + 0.5 * grainBig), 0.04, 1.0);`);
  });
  return material;
}
