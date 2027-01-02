/** Darkens the foot of every upright surface, where real walls collect dirt and lose light. */
import type * as THREE from 'three';
import { patchMaterial, worldAt } from './surface/patch';

export function groundShade<T extends THREE.Material>(material: T): T {
  patchMaterial(material, 'ground-shade', (shader) => {
    worldAt(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb *= abs(vWorldUp) > 0.5 ? 1.0 : mix(0.55, 1.0, smoothstep(0.0, 1.4, vWorldAt.y));`);
  });
  return material;
}
