/** A ruined city taken back by plants: broken buildings, wrecked cars, rubble and trees. */
import type { MapDef } from '../../core/types';
import { createBuilder } from './builder';
import { BAY, building, FLOOR, type Plan } from './construction/building';

const HALF = 135;
const CELL = 28;
const b = createBuilder(20261227);
const BRICK = [0xa8695a, 0x9a8f80, 0x7f8a8c];

function tree(x: number, z: number): void {
  const height = 4 + b.random() * 3;
  b.add('trunk', x, 0, z, 0.6, height, 0.6);
  b.decorate('canopy', x, height, z, 2.2 + b.random() * 1.6, b.random() * 6);
}
const bush = (x: number, z: number) => b.decorate('bush', x, 0, z, 0.6 + b.random() * 0.8, b.random() * 6);

const RUINS: Plan[] = [
  { bays: [3, 2], floors: 2, walls: 'brick' },
  { bays: [2, 2], floors: 3, walls: 'brick' },
  { bays: [3, 2], floors: 3, walls: 'render' },
  { bays: [4, 2], floors: 1, walls: 'brick' },
];
let ruins = 0;

/** A building nature is taking back: you can go in and up, and ivy hangs from every floor. */
function ruin(x: number, z: number): void {
  const plan = RUINS[ruins++ % RUINS.length]!;
  building(b, x, z, plan);
  const [w, d] = [plan.bays[0] * BAY, plan.bays[1] * BAY];
  for (let i = 0; i < 16; i++) {
    const level = 1 + Math.floor(b.random() * plan.floors);
    const front = i % 2 ? 1 : -1;
    const along = (b.random() - 0.5) * (i % 4 < 2 ? w : d);
    const [vx, vz, turn] = i % 4 < 2 ? [x + along, z + front * (d / 2 + 0.3), 0] : [x + front * (w / 2 + 0.3), z + along, Math.PI / 2];
    b.decorate('ivy', vx, level * FLOOR, vz, 1.2 + b.random() * 2.2, turn);
  }
  for (let i = 0; i < 9; i++) bush(x + (b.random() - 0.5) * (w + 3), z + (i % 2 ? 1 : -1) * (d / 2 + 0.6));
}

/** one destroyed car, narrow enough for the avenue and the pavement */
const WRECKS = ['wreck-derby', 'car-crashed', 'car-sedan-white', 'car-wagon', 'car-red'] as const;
/** heaps of two burnt cars, for the open plots */
const PILEUPS = ['wreck-burnt', 'wreck-police'] as const;
let parked = 0;
let piled = 0;
/** weeds round a wreck that has stood here for years */
function overgrow(x: number, z: number): void {
  bush(x + 2.9, z + 0.8);
  for (let i = 0; i < 7; i++) b.decorate('grass', x - 3 + b.random() * 6, 0, z - 1.8 + b.random() * 3.6, 0.25 + b.random() * 0.3, b.random() * 6);
}
/** an abandoned car, the next model in turn so neighbours never match */
function car(x: number, z: number, turn = b.pick([0, 2])): void {
  b.prop(WRECKS[parked++ % WRECKS.length]!, x, z, turn);
  overgrow(x, z);
}
function pileup(x: number, z: number, turn = b.pick([0, 1, 2, 3])): void {
  b.prop(PILEUPS[piled++ % PILEUPS.length]!, x, z, turn);
  overgrow(x, z);
}

/** what a city leaves behind on the pavement */
const litter = (x: number, z: number) => b.pick([
  () => b.prop('barrier', x, z, b.pick([0, 1])),
  () => { b.prop('dumpster', x, z, b.pick([0, 1])); b.prop('tyre', x + 1.5, z); },
  () => { b.prop('barrel', x, z); b.prop('barrel', x + 0.7, z + 0.3); },
  () => b.prop('utility-box', x, z),
  () => car(x, z, b.pick([0, 1, 2, 3])),
])();

const layouts: ((x: number, z: number) => void)[] = [
  ruin,
  (x, z) => { (parked % 3 ? pileup : car)(x - 4, z - 3); car(x + 4, z + 4); tree(x + 3, z - 6); },
  (x, z) => { // rubble mound
    for (let i = 0; i < 5; i++) b.add('rubble', x + i * 0.3, 0, z - i * 0.2, 8 - i * 1.4, (i + 1) * 0.34, 7 - i * 1.2);
    b.crate(x + 6, z + 4);
    tree(x - 6, z + 5);
  },
  (x, z) => { // small park
    for (const [dx, dz] of [[-6, -5], [5, -4], [-3, 5], [6, 6]] as const) tree(x + dx, z + dz);
    b.add('rubble', x, 0, z, 5, 1.2, 1);
    for (let i = 0; i < 6; i++) bush(x - 7 + b.random() * 14, z - 7 + b.random() * 14);
  },
  (x, z) => { // flat roofed shop, stairs to the roof
    b.add('building', x + 1, 0, z, 9, 3.2, 7, b.pick(BRICK));
    b.stairs(x - 3.8, z + 2, 3.2);
    b.add('building', x + 3, 3.2, z - 3.3, 5, 1.1, 0.4, 0x8d8477);
    b.decorate('ivy', x + 1, 3.2, z + 3.6, 3);
    tree(x + 8, z + 6);
  },
];

b.arena(HALF, 'street', 'fence');
for (let z = -HALF + 6; z < HALF - 6; z += 6) b.decorate('planks', -9 + b.random() * 18, 0, z, 0.5, b.random() * 6);
const count = Math.floor((HALF * 2) / CELL);
const margin = (HALF * 2 - count * CELL) / 2; // the blocks sit in the middle of the arena
for (let i = 0; i < count; i++) {
  for (let j = 0; j < count; j++) {
    const x = -HALF + margin + CELL * (i + 0.5) + (j % 2 ? 3 : -3);
    const z = -HALF + margin + CELL * (j + 0.5);
    // moss and grass breaking through the road
    for (let k = 0; k < 2; k++) {
      const [px, pz] = [x - 12 + b.random() * 24, z - 12 + b.random() * 24];
      b.decorate('moss', px, 0, pz, 3 + b.random() * 5, b.random() * 6);
      for (let t = 0; t < 22; t++) b.decorate('grass', px - 3 + b.random() * 6, 0, pz - 3 + b.random() * 6, 0.2 + b.random() * 0.4, b.random() * 6);
    }
    if (Math.abs(x) < 9) continue; // the avenue: the long sniper view
    (b.random() < 0.12 ? ruin : b.pick(layouts))(x, z);
    // loose cover between the plots, so there is no long walk in the open
    b.pick([
      () => tree(x + 12, z + 13),
      () => { b.add('rubble', x + 12, 0, z + 13, 3.5, 1.2, 0.9); b.decorate('bush', x + 14.4, 0, z + 13, 1.1); },
      () => { b.add('rubble', x + 12, 0, z + 13, 1.8, 1.8, 1.8); b.decorate('bush', x + 12, 0, z + 14.5, 1.3); },
    ])();
    litter(x - 12, z - 12);
    for (let k = 0; k < 14; k++) b.decorate('stone', x + 9 + b.random() * 7, 0, z - 12 + b.random() * 24, 0.06 + b.random() ** 2 * 0.25, b.random() * 6);
    if ((i + j) % 2 === 0) b.spawns.push({ x, y: 0, z: z + 10.5 });
  }
}
for (let z = -119; z <= 119; z += 17) car((z / 17) % 2 ? 4 : -4, z, 1);
pileup(-4, 56, 0);
pileup(4, -69, 1);
for (let i = 0; i < (HALF * 2) ** 2 / 144; i++) b.decorate('grass', -HALF + b.random() * HALF * 2, 0, -HALF + b.random() * HALF * 2, 0.3 + b.random() * 0.5, b.random() * 6);
b.spawns.push({ x: 0, y: 0, z: 18 }, { x: 0, y: 0, z: -18 }, { x: 5, y: 0, z: HALF - 8 }, { x: -5, y: 0, z: 8 - HALF });

export const overgrownCity: MapDef = { id: 'overgrown-city', name: 'Overgrown city', theme: 'city', surface: 'concrete', boxes: b.boxes, spawns: b.spawns, decor: b.decor, props: b.props };
