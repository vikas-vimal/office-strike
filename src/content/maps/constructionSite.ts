/** An abandoned, half finished building site: concrete shells to fight through, yards between them, tower cranes. */
import type { MapDef } from '../../core/types';
import { createBuilder } from './builder';
import { BAY, building, type Plan } from './construction/building';
import { cementStack, YARDS } from './construction/yards';

const HALF = 135;
const CELL = 28;
const b = createBuilder(20261226);

const PLANS: Plan[] = [
  { bays: [3, 2], floors: 2, walls: 'brick' },
  { bays: [3, 3], floors: 3, walls: 'render' },
  { bays: [4, 2], floors: 1, walls: 'brick' },
  { bays: [2, 2], floors: 3, walls: 'brick' },
  { bays: [3, 2], floors: 2, walls: 'render' },
];

/** cover between the plots, so there is no long walk in the open */
const cover: ((x: number, z: number) => void)[] = [
  (x, z) => { b.prop('barrier', x, z); b.prop('barrier', x + 1.7, z); b.prop('tyre', x - 1.4, z); },
  (x, z) => { cementStack(b, x, z, 5); b.prop('barrel', x + 1.2, z); },
  (x, z) => { b.prop('sandbags', x, z); b.prop('sandbags', x, z, 0, 0.34); b.prop('crate', x + 1.8, z, 1); },
  (x, z) => { b.prop('dumpster', x, z, b.pick([0, 1])); b.decorate('planks', x + 2, 0, z, 1, b.random() * 6); },
  (x, z) => { b.add('brick', x, 0, z, 3.5, 1.2, 0.3); },
];

const CRANES = [[-30, -38], [41, 45]] as const;

b.arena(HALF, 'dirt', 'fence');
b.add('gravel', 0, 0, 0, 9, 0.03, HALF * 2 - 1); // the access road: the long sniper view
const count = Math.floor((HALF * 2) / CELL);
const margin = (HALF * 2 - count * CELL) / 2; // the plots sit in the middle of the arena
for (let i = 0; i < count; i++) {
  for (let j = 0; j < count; j++) {
    const x = -HALF + margin + CELL * (i + 0.5) + (j % 2 ? 3 : -3);
    const z = -HALF + margin + CELL * (j + 0.5);
    if (Math.abs(x) < 9) continue;
    if (CRANES.some(([cx, cz]) => Math.abs(cx - x) < 14 && Math.abs(cz - z) < 14)) continue; // the mast needs its own ground
    if ((i * 2 + j * 3) % 7 === 0) {
      const plan = PLANS[(i + j) % PLANS.length]!;
      building(b, x, z, plan);
      // scaffolding left against the front
      if (b.random() < 0.7) b.prop('scaffolding', x + 3, z + (plan.bays[1] * BAY) / 2 + 0.9);
    } else YARDS[(i * 5 + j * 3 + Math.floor(b.random() * 2)) % YARDS.length]!(b, x, z);
    b.pick(cover)(x + 12, z + 12.5);
    if (b.random() < 0.8) b.pick(cover)(x - 1 + b.random() * 4, z - 13);
    if (b.random() < 0.6) b.pick(cover)(x - 13, z - 2 + b.random() * 4);
    // worn patches, so the ground is not one colour
    b.add('gravel', x - 3 + b.random() * 6, 0, z - 3 + b.random() * 6, 6 + b.random() * 9, 0.012 + b.random() * 0.01, 5 + b.random() * 8);
    if ((i + j) % 2 === 0) b.spawns.push({ x: x - 12, y: 0, z: z + 12 });
    if (b.random() < 0.25) b.decorate('puddle', x - 11, 0, z + 4, 1 + b.random() * 1.6, b.random() * 6);
    b.decorate('planks', x + 10 + b.random() * 4, 0, z - 8 + b.random() * 10, 1, b.random() * 6);
  }
}
for (let z = -120; z <= 120; z += 30) b.prop((z / 30) % 2 ? 'barrier' : 'crate', (z / 30) % 2 ? 3.4 : -3.4, z, 1);
// loose stones and grass, by area, so every size of site looks as busy
for (let i = 0; i < (HALF * 2) ** 2 / 50; i++) b.decorate('stone', -HALF + b.random() * HALF * 2, 0, -HALF + b.random() * HALF * 2, 0.04 + b.random() ** 3 * 0.18, b.random() * 6);
for (let i = 0; i < (HALF * 2) ** 2 / 185; i++) b.decorate('grass', -HALF + b.random() * HALF * 2, 0, -HALF + b.random() * HALF * 2, 0.15 + b.random() * 0.3, b.random() * 6);
for (const [x, z] of CRANES) {
  b.boxes.push({ kind: 'crane', hidden: true, center: { x, y: 17, z }, size: { x: 2, y: 34, z: 2 } });
  b.decorate('mast', x, 0, z, 1);
  b.decorate('jib', x, 34, z, 40, x > 0 ? 2.6 : 0.4);
}
b.spawns.push({ x: 0, y: 0, z: 20 }, { x: 0, y: 0, z: -20 }, { x: 4, y: 0, z: HALF - 8 }, { x: -4, y: 0, z: 8 - HALF });

export const constructionSite: MapDef = { id: 'construction-site', name: 'Construction site', theme: 'construction', surface: 'gravel', boxes: b.boxes, spawns: b.spawns, decor: b.decor, props: b.props };
