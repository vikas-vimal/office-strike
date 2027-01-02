/**
 * Real objects that maps can place. Each has a model in public/assets/models with the same id,
 * and simple boxes for walking and bullets. To add one: bake the model, then add a line here.
 */
export interface Solid { x: number; z: number; bottom: number; w: number; h: number; d: number }
/** how a model's paint takes the light, for models that come with a colour picture only */
export interface Finish { roughness: number; metalness: number }
export interface PropDef { solids: Solid[]; finish?: Finish }

const box = (w: number, h: number, d: number, x = 0, bottom = 0, z = 0): Solid => ({ x, z, bottom, w, h, d });
const plain = (w: number, h: number, d: number): PropDef => ({ solids: [box(w, h, d)] });
/** a low body you can climb onto, and the cabin on top of it */
const car = (w: number, h: number, d: number): PropDef => ({ solids: [box(w * 0.96, h * 0.58, d * 0.86), box(w * 0.48, h * 0.42, d * 0.8, 0, h * 0.58)] });
const truck = (w: number, h: number, d: number): PropDef => ({ solids: [box(w * 0.96, h * 0.55, d * 0.82), box(w * 0.34, h * 0.45, d * 0.8, w * 0.14, h * 0.55)] });

const GLOSS: Finish = { roughness: 0.22, metalness: 0.55 };
const WORN: Finish = { roughness: 0.55, metalness: 0.3 };
const RUSTED: Finish = { roughness: 0.75, metalness: 0.25 };
const painted = (def: PropDef, finish: Finish): PropDef => ({ ...def, finish });

const LIST = {
  'car-sedan-white': painted(car(4.6, 1.5, 2), GLOSS),
  'car-red': painted(car(4.2, 1.27, 1.75), GLOSS),
  'car-sedan-brown': painted(car(5.3, 1.31, 2.2), GLOSS),
  'car-wagon': painted(car(4.4, 1.49, 1.75), WORN),
  'car-crashed': painted(car(4.1, 1.8, 1.9), RUSTED),
  'car-van-small': plain(4.3, 1.8, 1.8),
  'truck-rusty': painted(truck(4.8, 1.7, 1.9), RUSTED),
  'truck-farm': painted(truck(5.2, 1.9, 2.3), WORN),
  'truck-cargo': painted(plain(6.7, 2.45, 2.7), WORN),
  'covered-car': car(4.3, 1.4, 1.75),
  excavator: { solids: [box(4.4, 1.2, 2.7, -1), box(2.4, 1.9, 2.3, -1.6, 1.2), box(3.2, 1.4, 0.8, 2.2, 0.6)] },
  barrier: plain(1.54, 0.83, 0.55),
  barrel: plain(0.56, 0.88, 0.56),
  crate: plain(1.3, 0.49, 0.55),
  'cement-bag': plain(0.7, 0.18, 0.47),
  pipes: plain(1.4, 1.95, 0.33),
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
