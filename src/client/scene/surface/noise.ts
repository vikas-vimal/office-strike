/** Procedural noise, made once in code: soft blotches that repeat without a seam. */
import * as THREE from 'three';

const SIZE = 128;

/** one grid of random values, smoothed between its points and wrapping at the edges */
function layer(cells: number, random: () => number): (x: number, y: number) => number {
  const grid = Array.from({ length: cells * cells }, random);
  const at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)]!;
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const [gx, gy] = [(x / SIZE) * cells, (y / SIZE) * cells];
    const [ix, iy] = [Math.floor(gx), Math.floor(gy)];
    const [fx, fy] = [ease(gx - ix), ease(gy - iy)];
    const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * fx;
    const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * fx;
    return top + (bottom - top) * fy;
  };
}

export function noiseValues(seed = 5): Uint8Array {
  let state = seed;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const layers = [4, 8, 16, 32].map((cells) => layer(cells, random));
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const value = layers.reduce((sum, at, i) => sum + at(x, y) / 2 ** (i + 1), 0) / 0.9375;
      data.fill(Math.round(value * 255), (y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4);
    }
  }
  return data;
}

let shared: THREE.DataTexture | null = null;
export function noiseTexture(): THREE.DataTexture {
  if (shared) return shared;
  shared = new THREE.DataTexture(noiseValues(), SIZE, SIZE);
  shared.wrapS = shared.wrapT = THREE.RepeatWrapping;
  shared.magFilter = THREE.LinearFilter;
  shared.minFilter = THREE.LinearMipmapLinearFilter;
  shared.generateMipmaps = true;
  shared.needsUpdate = true;
  return shared;
}
