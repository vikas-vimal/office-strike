/**
 * Real objects that maps can place. Each has a model in public/assets/models with the same id,
 * and simple boxes for walking and bullets. To add one: bake the model, then add a line here.
 */
import { VEHICLE_SOLIDS } from './vehicleSolids';

export interface Solid { x: number; z: number; bottom: number; w: number; h: number; d: number }
/** how a model's paint takes the light, for models that come with a colour picture only */
export interface Finish { roughness: number; metalness: number }
export interface PropDef { solids: Solid[]; finish?: Finish }

const box = (w: number, h: number, d: number, x = 0, bottom = 0, z = 0): Solid => ({ x, z, bottom, w, h, d });
const plain = (w: number, h: number, d: number): PropDef => ({ solids: [box(w, h, d)] });
/** a vehicle's boxes follow its model, see scripts/bake-solids.mjs */
const vehicle = (id: keyof typeof VEHICLE_SOLIDS): PropDef => ({ solids: VEHICLE_SOLIDS[id].map(([x, z, bottom, w, h, d]) => box(w, h, d, x, bottom, z)) });

const GLOSS: Finish = { roughness: 0.22, metalness: 0.55 };
const WORN: Finish = { roughness: 0.55, metalness: 0.3 };
const RUSTED: Finish = { roughness: 0.75, metalness: 0.25 };
const painted = (def: PropDef, finish: Finish): PropDef => ({ ...def, finish });

const LIST = {
  'car-sedan-white': painted(vehicle('car-sedan-white'), GLOSS),
  'car-red': painted(vehicle('car-red'), GLOSS),
  'car-sedan-brown': painted(vehicle('car-sedan-brown'), GLOSS),
  'car-wagon': painted(vehicle('car-wagon'), WORN),
  'car-crashed': painted(vehicle('car-crashed'), RUSTED),
  'car-van-small': vehicle('car-van-small'),
  'covered-car': vehicle('covered-car'),
  'wreck-police': vehicle('wreck-police'),
  'wreck-burnt': vehicle('wreck-burnt'),
  'wreck-derby': vehicle('wreck-derby'),
  'truck-ural': vehicle('truck-ural'),
  'truck-kamaz': vehicle('truck-kamaz'),
  'truck-army': vehicle('truck-army'),
  'truck-dump': vehicle('truck-dump'),
  'truck-dumper': vehicle('truck-dumper'),
  'truck-box': vehicle('truck-box'),
  trailer: vehicle('trailer'),
  pickup: vehicle('pickup'),
  'sedan-grey': vehicle('sedan-grey'),
  'coupe-red': vehicle('coupe-red'),
  'van-zuk': vehicle('van-zuk'),
  'van-black': vehicle('van-black'),
  excavator: { solids: [box(4.4, 1.2, 2.7, -1), box(2.4, 1.9, 2.3, -1.6, 1.2), box(3.2, 1.4, 0.8, 2.2, 0.6)] },
  barrier: plain(1.54, 0.83, 0.55),
  barrel: plain(0.56, 0.88, 0.56),
  crate: plain(1.3, 0.49, 0.55),
  'cement-bag': plain(0.7, 0.18, 0.47),
  ladder: plain(0.5, 1.33, 0.9),
  generator: plain(0.86, 0.58, 0.65),
  'utility-box': plain(0.58, 1.12, 0.5),
  'wooden-pallet': plain(1.2, 0.14, 0.8),
  sandbags: plain(1.9, 0.34, 0.8),
  scaffolding: { solids: [box(5.3, 0.15, 0.9, 0, 1.9), box(5.3, 0.15, 0.9, 0, 3.8), box(0.12, 5.2, 0.9, -2.6), box(0.12, 5.2, 0.9, 2.6)] },
  dumpster: plain(1.38, 1.33, 1.05),
  'portable-toilet': plain(1.4, 2.35, 1.35),
  tyre: plain(0.6, 0.6, 0.2),
} satisfies Record<string, PropDef>;
export type PropId = keyof typeof LIST;
export const PROPS: Record<PropId, PropDef> = LIST;
