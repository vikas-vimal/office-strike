/**
 * Where an aimed grenade or item is going, as one soft line along the flight it will really make, up to
 * the first thing it touches. So it goes in through a window as the grenade does, and what is behind a
 * wall or an object is hidden by it. Seen from the eye that flight starts in the middle of the screen, so
 * near the thrower the line is drawn aside: it comes in from the right shoulder, thick and close, bows up,
 * and has joined the real flight a few metres out. Only the picture is moved, never the distance.
 */
import * as THREE from 'three';
import type { Vec3 } from '../../core/types';

const SAMPLES = 64;
/** the line from side to side: soft edge, core, core, soft edge */
const SIDE = [-1, -0.3, 0.3, 1];
const ALPHA = [0, 0.8, 0.8, 0];
const COLOUR = [0xffa61a, 0xffe58a, 0xffe58a, 0xffa61a];
export const ACROSS = SIDE.length;
/** how much the line is moved aside at the thrower, on screen (-1..1 each way): off the right edge */
const SHOULDER = { x: 1.5, y: -0.65 };
/** how much higher it bows on the way to the real flight, as a share of half the screen's height */
const BOW = 0.35;
/** by here the line is the real flight: so many metres along it, and never later than this share of it */
const JOINED = { metres: 5, share: 0.7 };
/** as short on screen (halves of its height) as a step that shows no direction */
const STILL = 1e-4;
/** metres along the flight to the first point drawn */
const FIRST = 0.2;
/** half the width of line and glow: so many metres, but on screen never thinner or thicker than this (halves of its height) */
const HALF_WIDTH = { metres: 0.044, least: 0.009, most: 0.038 };
/** metres ahead: what is nearer, or behind the eye, is drawn as if it were here */
const CUT = 0.1;
/** metres the line is drawn nearer than the flight, so that the floor it lands on does not eat its end */
const NEARER = 0.1;

/** the point so many metres along the flight, and the flight's whole length */
function along(flight: Vec3[]): { length: number; at(metres: number, out: THREE.Vector3): THREE.Vector3 } {
  const done = [0];
  for (let i = 1; i < flight.length; i++) {
    const [a, b] = [flight[i - 1]!, flight[i]!];
    done.push(done[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
  }
  return {
    length: done.at(-1)!,
    at(metres, out) {
      let i = 1;
      while (i < flight.length - 1 && done[i]! < metres) i++;
      const [a, b] = [flight[i - 1]!, flight[i] ?? flight[i - 1]!];
      const step = (done[i] ?? 0) - done[i - 1]!;
      const t = step > 0 ? Math.min(1, Math.max(0, (metres - done[i - 1]!) / step)) : 1;
      return out.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
    },
  };
}

/** a flat strip of `SAMPLES` cross-sections; only the places of its corners change */
function strip(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const colour = new Float32Array(SAMPLES * ACROSS * 4);
  const shades = COLOUR.map((hex) => new THREE.Color(hex));
  for (let i = 0; i < SAMPLES * ACROSS; i++) {
    shades[i % ACROSS]!.toArray(colour, i * 4);
    colour[i * 4 + 3] = ALPHA[i % ACROSS]!;
  }
  const index: number[] = [];
  for (let i = 0; i + 1 < SAMPLES; i++) {
    for (let k = 0; k + 1 < ACROSS; k++) {
      const a = i * ACROSS + k;
      const b = a + ACROSS;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SAMPLES * ACROSS * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 4));
  geometry.setIndex(index);
  return geometry;
}

export function createThrowArc(scene: THREE.Scene) {
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide });
  const line = new THREE.Mesh(strip(), material);
  line.frustumCulled = false;
  line.matrixAutoUpdate = false; // the corners are written as the camera sees them
  line.visible = false;
  scene.add(line);
  const places = line.geometry.getAttribute('position') as THREE.BufferAttribute;
  /** the middle of the line on screen, and how far ahead each point of it is */
  const spine = Array.from({ length: SAMPLES }, () => ({ x: 0, y: 0, ahead: 1 }));
  const point = new THREE.Vector3();

  return {
    show(flight: Vec3[] | null, camera: THREE.PerspectiveCamera): void {
      line.visible = !!flight?.length;
      if (!flight?.length) return;
      camera.updateMatrixWorld();
      line.matrix.copy(camera.matrixWorld);
      line.matrixWorldNeedsUpdate = true;
      // half the width and the height of what is seen at one metre
      const wide = 1 / camera.projectionMatrix.elements[0]!;
      const tall = 1 / camera.projectionMatrix.elements[5]!;
      const path = along(flight);
      const first = Math.min(FIRST, path.length);
      const joined = Math.max(1e-6, Math.min(JOINED.metres, path.length * JOINED.share));

      for (let i = 0; i < SAMPLES; i++) {
        // closer together near the eye, where a short step is a long way on screen
        const metres = first + (path.length - first) * (i / (SAMPLES - 1)) ** 2;
        path.at(metres, point).applyMatrix4(camera.matrixWorldInverse);
        const u = Math.min(1, metres / joined);
        // sideways it joins sooner than the bow comes down, so the line runs into the flight from above
        const [aside, bow] = [(1 - u) ** 3, 6.75 * u * (1 - u) ** 2];
        const s = spine[i]!;
        s.ahead = Math.max(CUT, -point.z);
        s.x = point.x / (s.ahead * wide) + SHOULDER.x * aside;
        s.y = point.y / (s.ahead * tall) + SHOULDER.y * aside + BOW * bow;
      }

      const aspect = wide / tall;
      let half = HALF_WIDTH.most;
      let [dx, dy] = [-1, 0];
      for (let i = 0; i < SAMPLES; i++) {
        const before = spine[Math.max(0, i - 1)]!;
        const after = spine[Math.min(SAMPLES - 1, i + 1)]!;
        // far off, the flight can run straight away from the eye: keep the last direction it had on screen
        const [across, up] = [(after.x - before.x) * aspect, after.y - before.y];
        if (Math.hypot(across, up) > STILL) [dx, dy] = [across, up];
        const long = Math.hypot(dx, dy) || 1;
        const s = spine[i]!;
        // never thicker again further along, even where the line comes back towards the eye
        half = Math.min(half, Math.max(HALF_WIDTH.least, HALF_WIDTH.metres / (s.ahead * tall)));
        for (let k = 0; k < ACROSS; k++) {
          // square to the line, as measured on screen
          const x = s.x - ((dy / long) * half * SIDE[k]!) / aspect;
          const y = s.y + (dx / long) * half * SIDE[k]!;
          // scaled towards the eye: the same place on screen, only nearer
          const ahead = Math.max(CUT, s.ahead - NEARER);
          places.setXYZ(i * ACROSS + k, x * ahead * wide, y * ahead * tall, -ahead);
        }
      }
      places.needsUpdate = true;
    },
  };
}
