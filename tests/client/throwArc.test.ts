import * as THREE from 'three';
import { expect, it } from 'vitest';
import { ACROSS, createThrowArc } from '../../src/client/scene/throwArc';

/** a player at the origin, eyes 1.6 m up, looking along -z */
function looking(fov = 78, aspect = 16 / 10, pitch = 0) {
  const camera = new THREE.PerspectiveCamera(fov, aspect, 0.08, 1200);
  camera.position.set(0, 1.6, 0);
  camera.rotation.set(pitch, 0, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return camera;
}
/** a throw that first lands on the floor `metres` ahead: gravity's curve from the eye, as the game flies it */
function landingAt(metres: number) {
  const time = metres / 23;
  const rise = (-1.6 + 0.5 * 12.85 * time ** 2) / time;
  return Array.from({ length: 61 }, (_, i) => {
    const t = (time * i) / 60;
    return { x: 0, y: 1.6 + rise * t - 0.5 * 12.85 * t ** 2, z: (-metres * i) / 60 };
  });
}
/** a flat desktop window, a squarer one, a phone held sideways and a very wide screen */
const WINDOWS = [16 / 10, 4 / 3, 19.5 / 9, 21 / 9];
/** aimed, and where that throw lands: down, level, raised, lobbed */
const THROWS: [number, number][] = [[-0.5, 3], [0, 12], [0.2, 23], [0.45, 37]];

function setup() {
  const scene = new THREE.Scene();
  const arc = createThrowArc(scene);
  const mesh = scene.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** every vertex of the line, where it stands in the world */
  const vertices = () => {
    const at = mesh.geometry.getAttribute('position');
    return Array.from({ length: at.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(at, i).applyMatrix4(mesh.matrix));
  };
  /** the middle of the line along its length: in the world, on screen (-1..1 each way), and its half width there */
  const spine = (camera: THREE.PerspectiveCamera) => {
    const all = vertices();
    return Array.from({ length: all.length / ACROSS }, (_, i) => {
      const section = all.slice(i * ACROSS, (i + 1) * ACROSS);
      const world = section.reduce((sum, v) => sum.add(v), new THREE.Vector3()).divideScalar(ACROSS);
      const [a, b] = [section[0]!.clone().project(camera), section.at(-1)!.clone().project(camera)];
      return { world, screen: world.clone().project(camera), half: Math.hypot((a.x - b.x) * camera.aspect, a.y - b.y) / 2 };
    });
  };
  /** the height at which the line comes over the right edge of the screen */
  const entry = (line: { screen: THREE.Vector3 }[]) => {
    const i = line.findIndex((p) => p.screen.x <= 1);
    const [a, b] = [line[i - 1]!.screen, line[i]!.screen];
    return a.y + ((b.y - a.y) * (a.x - 1)) / (a.x - b.x);
  };
  /** what of the line can be seen */
  const onScreen = (line: { screen: THREE.Vector3 }[]) => line.map((p) => p.screen).filter((p) => Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1);
  return { scene, arc, mesh, vertices, spine, entry, onScreen };
}

it('draws nothing until a throw is aimed, and then one line in one draw call', () => {
  const { scene, arc, mesh } = setup();
  expect(mesh.visible).toBe(false);
  arc.show(landingAt(12), looking());
  expect(mesh.visible).toBe(true);
  expect(scene.children).toHaveLength(1);
  arc.show(null, looking());
  expect(mesh.visible).toBe(false);
});

it('leaves from the right shoulder, out of sight, and comes in over the right edge a bit below the middle', () => {
  for (const aspect of WINDOWS) {
    for (const [pitch, metres] of THROWS) {
      const { arc, spine, entry } = setup();
      const camera = looking(78, aspect, pitch);
      arc.show(landingAt(metres), camera);
      const line = spine(camera);
      // its first point is as close as the lens can see, to the right of the eye and below it, and off screen
      const start = line[0]!.world.clone().applyMatrix4(camera.matrixWorldInverse);
      expect(-start.z).toBeLessThan(0.2);
      expect(start.x).toBeGreaterThan(0.1);
      expect(start.y).toBeLessThan(0);
      expect(line[0]!.screen.x).toBeGreaterThan(1.1);
      expect(entry(line)).toBeGreaterThan(-0.55);
      expect(entry(line)).toBeLessThan(-0.15);
    }
  }
});

it('is one round arc over the right half of the screen, with no corner and no wiggle', () => {
  for (const aspect of WINDOWS) {
    for (const [pitch, metres] of THROWS) {
      const { arc, spine, onScreen } = setup();
      const camera = looking(78, aspect, pitch);
      arc.show(landingAt(metres), camera);
      const seen = onScreen(spine(camera));
      // walking from the edge to the spot it only ever turns one way, and never sharply; a step of a few
      // pixels shows no direction, so it is taken with the next
      const steps = seen.reduce((kept, p) => (Math.hypot((p.x - kept.at(-1)!.x) * aspect, p.y - kept.at(-1)!.y) < 0.03 ? kept : [...kept, p]), [seen[0]!]);
      for (let i = 2; i < steps.length; i++) {
        const [a, b, c] = [steps[i - 2]!, steps[i - 1]!, steps[i]!];
        const one = Math.atan2(b.y - a.y, (b.x - a.x) * aspect);
        const two = Math.atan2(c.y - b.y, (c.x - b.x) * aspect);
        const turn = Math.atan2(Math.sin(two - one), Math.cos(two - one));
        expect(turn).toBeGreaterThan(-0.01);
        expect(turn).toBeLessThan(0.4);
      }
      const top = seen.reduce((high, p) => (p.y > high.y ? p : high));
      expect(top.x).toBeGreaterThan(0.2);
      expect(top.x).toBeLessThan(0.8);
      expect(top.y).toBeGreaterThan(seen.at(-1)!.y + 0.1); // it comes down onto the spot
    }
  }
});

it('is thick close by and thins as it goes away', () => {
  const { arc, spine } = setup();
  const camera = looking();
  arc.show(landingAt(20), camera);
  const line = spine(camera);
  const near = line.find((p) => p.screen.x <= 1)!;
  expect(near.half).toBeGreaterThan(line.at(-1)!.half * 3);
  for (let i = 1; i < line.length; i++) expect(line[i]!.half).toBeLessThanOrEqual(line[i - 1]!.half + 1e-4);
});

it('ends exactly on the spot where the throw first lands, at any angle and in any window', () => {
  const flight = landingAt(20);
  const spot = new THREE.Vector3(0, 0, -20);
  for (const pitch of [-1.2, -0.3, 0, 0.45, 0.9]) {
    for (const aspect of WINDOWS) {
      const { arc, spine } = setup();
      const camera = looking(78, aspect, pitch);
      arc.show(flight, camera);
      const end = spine(camera).at(-1)!.world;
      const ahead = (v: THREE.Vector3) => -v.clone().applyMatrix4(camera.matrixWorldInverse).z;
      if (ahead(spot) < 1) continue; // behind the lens: nothing of the spot can be seen
      const [a, b] = [end.clone().project(camera), spot.clone().project(camera)];
      expect(a.x).toBeCloseTo(b.x, 3);
      expect(a.y).toBeCloseTo(b.y, 3);
      expect(ahead(spot) - ahead(end)).toBeGreaterThan(0.05); // a little nearer, so the floor does not eat it
      expect(ahead(spot) - ahead(end)).toBeLessThan(0.2); // and never so much that a wall stops hiding it
    }
  }
});

it('is the real flight beyond arm\u2019s reach, so it goes through a window as the grenade does', () => {
  // a real flight that drops as it goes, aimed a little up
  const flight = Array.from({ length: 41 }, (_, i) => ({ x: 0, y: 1.6 + 0.1 * i * 0.4 - 0.012 * (i * 0.4) ** 2, z: -i * 0.4 }));
  /** the real flight's height on screen at a distance ahead */
  const heightAt = (camera: THREE.PerspectiveCamera, z: number) =>
    new THREE.Vector3(0, 1.6 - 0.1 * z - 0.012 * z ** 2, z).project(camera);
  for (const aspect of WINDOWS) {
    const { arc, spine } = setup();
    const camera = looking(78, aspect, 0.1);
    arc.show(flight, camera);
    const beyond = spine(camera).filter((p) => p.world.z < -6.5);
    expect(beyond.length).toBeGreaterThan(5);
    for (const p of beyond) {
      const real = heightAt(camera, p.world.z);
      expect(Math.abs(p.screen.x - real.x)).toBeLessThan(0.005);
      expect(Math.abs(p.screen.y - real.y)).toBeLessThan(0.01);
    }
  }
});

it('stays whole when the throw lands at your feet or behind the lens', () => {
  for (const [pitch, z] of [[1.5, -0.3], [-1.5, -0.3], [0, 0.5], [1.5, -40]] as const) {
    const { arc, vertices } = setup();
    arc.show([{ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z }], looking(78, 16 / 10, pitch));
    for (const v of vertices()) expect(Number.isFinite(v.x + v.y + v.z)).toBe(true);
  }
});

it('is unbroken and see-through, with a soft edge, and is hidden by what is in front of it', () => {
  const { arc, mesh, vertices } = setup();
  arc.show(landingAt(12), looking());
  const index = mesh.geometry.getIndex()!;
  const joined = new Set<number>();
  for (let i = 0; i < index.count; i += 3) {
    const sections = [0, 1, 2].map((k) => Math.floor(index.getX(i + k) / ACROSS));
    if (Math.max(...sections) === Math.min(...sections) + 1) joined.add(Math.min(...sections));
  }
  expect(joined.size).toBe(vertices().length / ACROSS - 1); // no gaps, so no dashes
  const colour = mesh.geometry.getAttribute('color');
  expect(colour.itemSize).toBe(4);
  const alpha = Array.from({ length: colour.count }, (_, i) => colour.getW(i));
  expect(Math.max(...alpha)).toBeLessThan(1);
  expect(Math.max(...alpha)).toBeGreaterThan(0.6);
  expect(alpha.slice(0, ACROSS).at(0)).toBe(0);
  expect(alpha.slice(0, ACROSS).at(-1)).toBe(0);
  expect(mesh.material.transparent).toBe(true);
  expect(mesh.material.depthTest).toBe(true);
  expect(mesh.material.depthWrite).toBe(false);
});
