/** Lets several modules each change a material's shader, one after another. */
import type * as THREE from 'three';

type Shader = THREE.WebGLProgramParametersWithUniforms;

/** `key` names the change: materials with the same list of changes share one built shader */
export function patchMaterial(material: THREE.Material, key: string, change: (shader: Shader) => void): void {
  const before = material.onBeforeCompile;
  const keys = [...((material.userData.patches as string[] | undefined) ?? []), key];
  material.userData.patches = keys;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    change(shader);
  };
  material.customProgramCacheKey = () => keys.join('+');
}

/** hands the fragment shader `vWorldAt` and `vWorldUp`; safe to ask for more than once */
export function worldAt(shader: Shader): void {
  if (shader.vertexShader.includes('vWorldAt')) return;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWorldAt;\nvarying float vWorldUp;')
    .replace('#include <project_vertex>', `#include <project_vertex>
      vec4 worldAt = vec4(transformed, 1.0);
      vec3 worldNormal = objectNormal;
      #ifdef USE_INSTANCING
        worldAt = instanceMatrix * worldAt;
        worldNormal = mat3(instanceMatrix) * worldNormal;
      #endif
      vWorldAt = (modelMatrix * worldAt).xyz;
      vWorldUp = normalize(mat3(modelMatrix) * worldNormal).y;`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorldAt;\nvarying float vWorldUp;');
}
