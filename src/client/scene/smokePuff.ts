/** A soft ragged ball of smoke, made in code from noise: the picture every smoke and dust puff is drawn with. */
import * as THREE from 'three';
import { noiseValues } from './surface/noise';

export function smokePicture(): THREE.DataTexture {
  const noise = noiseValues(23);
  const size = Math.sqrt(noise.length / 4);
  const data = new Uint8Array(noise.length).fill(255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const at = (y * size + x) * 4;
      const out = Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) * 2;
      // the noise eats into the rim, so the edge is broken and never a circle
      const body = Math.max(0, Math.min(1, (1 - out - (noise[at]! / 255 - 0.5) * 0.9) * 1.7));
      data[at + 3] = out >= 1 ? 0 : Math.round(body * 255);
    }
  }
  const t = new THREE.DataTexture(data, size, size);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
