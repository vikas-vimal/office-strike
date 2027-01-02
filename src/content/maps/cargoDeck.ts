/** Cargo deck: container blocks on a ship deck. Generated from a fixed seed, so every browser builds the same map. */
import type { Box, MapDef, Prop, Vec3 } from '../../core/types';
import { placer } from './builder';
import type { PropId } from '../props';
import { block } from './structures/block';
import { lighthouse } from './structures/lighthouse';
import type { Built, Site } from './structures/site';

export const HALF = 120;
const CELL = 20;
const HIGH = 2.6;
const WIDE = 2.45;
const PAINT = [0xb03a2e, 0x1f618d, 0x1e8449, 0xb9770e, 0x6c3483, 0x7f8c8d, 0xa93226, 0x2874a6];

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const boxes: Box[] = [];
const spawns: Vec3[] = [];
const props: Prop[] = [];
const prop = placer(boxes, props, () => HALF);
const random = seeded(20261225);
const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)]!;

const add = (kind: string, x: number, bottom: number, z: number, w: number, h: number, d: number, color?: number) =>
  boxes.push({ kind, color, center: { x, y: bottom + h / 2, z }, size: { x: w, y: h, z: d } });

function container(x: number, z: number, alongX: boolean, level = 0, length = 12.2): void {
  add('container', x, level * HIGH, z, alongX ? length : WIDE, HIGH, alongX ? WIDE : length, pick(PAINT));
}

/** Steps a player can walk up (each below the step height) onto a container roof. */
function stairs(x: number, z: number): void {
  const steps = 9;
  if (x - steps * 0.55 < 1 - HALF) return; // no room for them inside the rail
  for (let i = 0; i < steps; i++) add('stairs', x - (steps - 1 - i) * 0.55, 0, z, 0.55, ((i + 1) * HIGH) / steps, 1.6);
}

const crate = (x: number, z: number, size = 1.2, bottom = 0) => add('crate', x, bottom, z, size, size, size);
/** how far from a container's middle line a crate sits to touch its side */
const BESIDE = WIDE / 2 + 0.62;
const barrel = (x: number, z: number) => prop('barrel', x, z);
/** Big crates up the side of a stack with no lower roof to climb from: ground, 1.8, 3.6, then the top. */
function crateSteps(x: number, z: number, stepX: number, stepZ: number): void {
  crate(x, z, 1.8);
  crate(x, z, 1.8, 1.8);
  crate(x + stepX, z + stepZ, 1.8);
}
/** how far from a container's middle line a big crate sits to touch its side */
const AGAINST = WIDE / 2 + 0.92;

const loose = seeded(31); // its own dice, so freight never moves the containers
/** loose freight waiting to be lashed down */
const freight: ((x: number, z: number) => void)[] = [
  (x, z) => { for (let i = 0; i < 4; i++) prop('wooden-pallet', x, z, 0, i * 0.14); prop('barrel', x + 1.3, z); prop('barrel', x + 1.3, z + 0.7); },
  (x, z) => { prop('generator', x, z); prop('utility-box', x + 1.2, z, 1); prop('tyre', x - 1, z); },
  (x, z) => { prop('sandbags', x, z); prop('sandbags', x, z, 0, 0.34); },
  (x, z) => { prop('dumpster', x, z, 1); },
];
/** vehicles being shipped */
const VEHICLES: PropId[] = ['trailer', 'sedan-grey', 'truck-box', 'van-zuk', 'coupe-red', 'truck-army', 'van-black', 'covered-car'];
let shipped = 0;
const vehicle = (x: number, z: number, turn: number) => prop(VEHICLES[shipped++ % VEHICLES.length]!, x, z, turn);

const layouts: ((x: number, z: number) => void)[] = [
  (x, z) => { container(x, z - 4, true); container(x, z + 4, true); crate(x + 2, z - 4 + BESIDE); },
  (x, z) => { container(x - 4, z, false); container(x - 4, z, false, 1); container(x + 4, z + 1, false); crate(x + 4 + BESIDE, z + 3); crateSteps(x - 4 + AGAINST, z, 0, -1.85); },
  (x, z) => { container(x + 1.5, z, true); stairs(x - 4.9, z); crate(x + 9, z + 3, 1.2); },
  (x, z) => { container(x - 3, z - 3, true, 0, 6.1); container(x + 3, z + 3, false, 0, 6.1); crate(x - 3, z - 3 + BESIDE); barrel(x, z); barrel(x + 1, z + 0.3); },
  (x, z) => { crate(x, z, 1.8); crate(x + 1.9, z, 1.2); crate(x, z, 1, 1.8); crate(x - 5, z + 5); barrel(x + 6, z - 5); barrel(x + 6.9, z - 4.6); },
  (x, z) => { container(x, z, false); container(x, z, false, 1); container(x + 2.5, z, false); crate(x + 2.5 + BESIDE, z); crate(x + 2.5 - WIDE / 2 + 0.6, z + 3, 1.2, HIGH); },
  (x, z) => { container(x, z, true); container(x, z, true, 1); crate(x - 7.6, z); crate(x + 7.6, z + 1); crateSteps(x + 3, z + AGAINST, -1.85, 0); },
];

const site: Site = { add, prop, crate };

/** The buildings and lighthouses, each in its own block of the yard. Add one by naming a free block. */
const LANDMARKS: Record<string, { name: string; build(x: number, z: number): Built }> = {
  '2,3': {
    name: 'port office',
    build: (x, z) => {
      const built = block(site, x, z, { bays: [3, 2], floors: 3, walls: { kind: 'paint', color: 0xdccfae }, trim: 0x2f5d7c, window: 2.6, entrance: 'door', roof: { kind: 'deck', color: 0x8b9499, cabin: true } });
      prop('utility-box', x + 3, z - 3); crate(x + 1, z - 2.5, 1); prop('barrel', x + 6.3, z - 1);
      prop('cement-bag', x + 3, z + 1.5, 1, 3.2); crate(x + 1, z + 2, 1, 6.4);
      return built;
    },
  },
  '3,7': {
    name: 'warehouse',
    build: (x, z) => {
      const built = block(site, x, z, { bays: [3, 2], floors: 2, walls: { kind: 'paint', color: 0x6f8797 }, trim: 0x33434f, window: 1.4, entrance: 'gate', roof: { kind: 'gable', color: 0x8c4a37 } });
      crate(x + 3.5, z - 2.5, 1.8); crate(x + 5.6, z - 2.5, 1.2); crate(x - 0.5, z + 1.5, 1.2);
      for (let i = 0; i < 4; i++) prop('wooden-pallet', x - 5, z + 3, 0, i * 0.14);
      prop('barrel', x + 6.4, z); crate(x + 1, z + 1, 1.2, 3.2);
      return built;
    },
  },
  '9,8': {
    name: 'customs block',
    build: (x, z) => {
      const built = block(site, x, z, { bays: [2, 2], floors: 3, walls: { kind: 'brick' }, trim: 0xe6dfd0, window: 1.4, entrance: 'door', roof: { kind: 'flat', color: 0x7d868c } });
      prop('barrel', x + 3.8, z); crate(x - 0.5, z + 2.5, 1); crate(x + 1, z + 1, 1, 3.2); prop('utility-box', x + 3.8, z - 3, 0, 6.4);
      return built;
    },
  },
  '1,10': { name: 'lighthouse', build: (x, z) => lighthouse(site, x, z) },
  '10,1': { name: 'lighthouse', build: (x, z) => lighthouse(site, x, z) },
};
export const cargoLandmarks: ({ name: string; x: number; z: number } & Built)[] = [];

// deck and sides
add('deck', 0, -1, 0, HALF * 2, 1, HALF * 2);
for (const side of [-1, 1]) {
  add('rail', 0, 0, side * HALF, HALF * 2, 1.7, 0.4); // too high to jump over
  add('rail', side * HALF, 0, 0, 0.4, 1.7, HALF * 2);
}

// container blocks; lanes are staggered so only the centre lane runs the whole deck
const count = (HALF * 2) / CELL;
for (let i = 0; i < count; i++) {
  for (let j = 0; j < count; j++) {
    const stagger = (j % 2 ? 1 : -1) * 3;
    const x = -HALF + CELL * (i + 0.5) + stagger;
    const z = -HALF + CELL * (j + 0.5);
    if (Math.abs(x) < 8) continue; // centre lane: the long sniper view
    const plaza = Math.abs(x) < 26 && Math.abs(z) < 22;
    if (plaza) { crate(x, z, 1.2); barrel(x + 3, z + 2); continue; }
    const before = { boxes: boxes.length, props: props.length };
    if ((i + j * 2) % 9 === 4) for (const dz of [-6, 0, 6]) vehicle(x, z + dz, 0);
    else {
      pick(layouts)(x, z);
      freight[Math.floor(loose() * freight.length)]!(x + 8.5, z - 7.5);
    }
    const landmark = LANDMARKS[`${i},${j}`];
    if (landmark) {
      // laid out first and then cleared, so every other block stays the way players know it
      boxes.length = before.boxes;
      props.length = before.props;
      cargoLandmarks.push({ name: landmark.name, x, z, ...landmark.build(x, z) });
    }
    if (i % 2 === 1 && j % 2 === 1) spawns.push({ x, y: 0, z: z + 8.5 });
  }
}
// cover along the centre lane, and two gantry cranes
for (let z = -104; z <= 104; z += 26) crate((z / 26) % 2 ? 4 : -4, z, 1.3);
for (const z of [-40, 60]) {
  for (const x of [-14, 14]) add('crane', x, 0, z, 1.6, 18, 1.6);
  add('crane', 0, 18, z, 34, 1.8, 2);
}
spawns.push({ x: 0, y: 0, z: 12 }, { x: 0, y: 0, z: -12 }, { x: 5, y: 0, z: HALF - 20 }, { x: -5, y: 0, z: 20 - HALF });

export const cargoDeck: MapDef = { id: 'cargo-deck', name: 'Cargo deck', theme: 'cargo', surface: 'metal', boxes, spawns, props };
