/**
 * The open plots of the site. Each one is a place with a purpose, and keeps within 9 m of its centre
 * so the ground to its south stays free for a spawn. To add one, write it and list it in YARDS.
 */
import type { Builder } from '../builder';

export type Yard = (b: Builder, x: number, z: number) => void;

export function cementStack(b: Builder, x: number, z: number, high = 3): void {
  b.prop('wooden-pallet', x, z);
  for (let i = 0; i < high; i++) for (const dz of [-0.25, 0.25]) b.prop('cement-bag', x, z + dz, 0, 0.14 + i * 0.18);
}

/** sand or gravel: walkable steps under a drawn heap */
function heap(b: Builder, x: number, z: number, radius: number, kind: 'heap' | 'gravelheap'): void {
  const steps = Math.floor((radius * 0.45) / 0.3);
  for (let i = 0; i < steps; i++) {
    const size = radius * 1.5 * (1 - i / (steps + 0.5));
    b.boxes.push({ kind: 'prop', hidden: true, center: { x, y: i * 0.3 + 0.15, z }, size: { x: size, y: 0.3, z: size } });
  }
  b.decorate(kind, x, 0, z, radius, b.random() * 6);
}

const material: Yard = (b, x, z) => {
  for (const dx of [-5, -3.2, -1.4]) cementStack(b, x + dx, z - 4, 2 + Math.floor(b.random() * 4));
  b.prop('wooden-pallet', x - 5, z + 3, 1);
  b.prop('wooden-pallet', x - 5, z + 3, 0, 0.14);
  b.prop('barrel', x + 1, z + 3);
  b.prop('barrel', x + 1.7, z + 3.4);
  b.prop('crate', x + 2.5, z - 2);
  for (let i = 0; i < 4; i++) b.decorate('planks', x - 2 + b.random() * 6, 0, z + 2 + b.random() * 4, 1.1, b.random() * 6);
};

const earthworks: Yard = (b, x, z) => {
  b.prop('excavator', x - 1, z - 1, b.pick([0, 1, 2, 3]));
  heap(b, x + 6, z - 4, 3.6, 'heap');
  heap(b, x - 7, z + 4, 3, 'gravelheap');
  for (const dx of [-2, 0, 2, 4]) b.prop('barrier', x + dx, z + 6.5);
  b.decorate('puddle', x + 3, 0, z + 3, 2.4, b.random() * 6);
};

const office: Yard = (b, x, z) => {
  const paint = () => b.pick([0x2874a6, 0xd5d8dc, 0xb9770e, 0x4d6b50]);
  b.add('portacabin', x - 1, 0, z - 5, 8, 2.6, 3, paint());
  b.add('portacabin', x + 0.5, 2.6, z - 5, 5, 2.6, 3, paint());
  b.stairs(x - 5.3, z - 5, 2.6); // up to the lower roof; the crate there leads to the upper one
  b.crate(x - 2.62, z - 5, 1.2, 2.6);
  b.add('portacabin', x + 6, 0, z + 1, 3, 2.6, 6, paint());
  b.prop('portable-toilet', x - 7, z + 3, 1);
  b.prop('portable-toilet', x - 7, z + 4.6, 1);
  b.prop('generator', x + 3.5, z + 5);
  b.prop('utility-box', x + 3.6, z - 2.8);
  b.prop('dumpster', x - 3, z + 5.5);
  b.prop('wooden-pallet', x + 1, z - 1.5);
};

/** the big trucks that haul to the site, each in its turn */
const HAULERS = ['truck-dump', 'truck-kamaz', 'truck-ural'] as const;
let hauled = 0;

const pipeYard: Yard = (b, x, z) => {
  for (const [dx, dz] of [[-5, -3], [-3.4, -3], [-1.8, -3], [-4.2, 3], [-2.6, 3]] as const) {
    b.decorate('culvert', x + dx, 0, z + dz, 1.45, Math.PI / 2);
    b.boxes.push({ kind: 'prop', hidden: true, center: { x: x + dx, y: 0.72, z: z + dz }, size: { x: 1.45, y: 1.45, z: 2 } });
  }
  b.prop(HAULERS[hauled++ % HAULERS.length]!, x + 4, z, 1);
  b.prop('tyre', x + 1, z + 5);
  b.prop('sandbags', x - 5, z + 7);
  b.decorate('puddle', x, 0, z, 1.8, b.random() * 6);
};

const parking: Yard = (b, x, z) => {
  const cars = ['pickup', 'truck-dumper', 'van-zuk', 'truck-ural', 'covered-car', 'van-black'] as const;
  for (const dx of [-5, 0, 5]) if (b.random() < 0.8) b.prop(b.pick([...cars]), x + dx, z - 1 + b.random() * 2, b.pick([1, 3]));
  b.prop('barrier', x - 6, z + 5);
  b.prop('tyre', x + 3, z + 4);
  b.prop('barrel', x + 6, z + 5);
};

/** a building that only got as far as its ground slab */
const foundation: Yard = (b, x, z) => {
  b.add('concrete', x, 0, z - 1, 13, 0.3, 9);
  for (const dx of [-6, -2, 2, 6]) for (const dz of [-5, -1, 3]) {
    const tall = 0.5 + b.random() * 2;
    b.add('concrete', x + dx, 0.3, z + dz, 0.45, tall, 0.45);
    b.decorate('rebar', x + dx, 0.3 + tall, z + dz, 0.8 + b.random() * 0.5, b.random() * 6);
  }
  b.add('brick', x - 4, 0.3, z - 5, 3.55, 1.4, 0.25);
  b.add('brick', x + 2, 0.3, z - 3, 0.25, 0.9, 3.55);
  b.prop('scaffolding', x + 3, z + 4.5);
  b.prop('sandbags', x - 4, z + 6);
  cementStack(b, x + 8, z + 3, 2);
  b.decorate('planks', x - 1, 0.3, z, 1.2, b.random() * 6);
};

export const YARDS: Yard[] = [material, earthworks, office, pipeYard, parking, foundation];
