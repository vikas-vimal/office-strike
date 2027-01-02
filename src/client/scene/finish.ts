/** Gives a model's paint its shine, where the file says nothing better than "dull" for every part. */
import * as THREE from 'three';
import type { Finish } from '../../content/props';

export function applyFinish(model: THREE.Object3D, finish: Finish | undefined): THREE.Object3D {
  if (!finish) return model;
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const material of [o.material].flat()) {
      if (material instanceof THREE.MeshStandardMaterial) Object.assign(material, finish);
    }
  });
  return model;
}
