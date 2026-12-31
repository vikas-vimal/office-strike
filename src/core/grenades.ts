/** Thrown grenades: flight under gravity, bouncing off the map, and going off after a fuse. */
import { createBoxIndex, type Near } from './boxIndex';
import { EYE, HEIGHT, PRONE, THROW_GRAVITY, TICK_HZ } from './constants';
import { faceNormal, segmentBox } from './hit';
import type { Box, PlayerId, Vec3 } from './types';

/** Everything a grenade may do when it goes off. New grenades need only this. */
export interface BurstContext {
  pos: Vec3;
  /** who threw it */
  owner: PlayerId;
  players: { id: PlayerId; feet: Vec3; eye: Vec3; chest: Vec3; yaw: number; pitch: number }[];
  clear(from: Vec3, to: Vec3): boolean;
  damage(id: PlayerId, amount: number): void;
  /** `strength` 0..1 is how white the screen goes */
  flash(id: PlayerId, seconds: number, strength: number): void;
}
export interface GrenadeDef {
  id: string;
  name: string;
  perLife: number; // given at spawn, and the most a player can carry
  fuseSec: number;
  throwSpeed: number;
  burst(context: BurstContext): void;
}
export interface Grenades { all(): GrenadeDef[]; get(id: string): GrenadeDef }
interface Live { id: number; owner: PlayerId; def: GrenadeDef; pos: Vec3; vel: Vec3; fuse: number }

const RESTITUTION = 0.45;
const FRICTION = 0.7;
const SKIN = 0.02;
/** metres a second into a surface, below which a touch makes no sound: it is rolling or settling */
const KNOCK_SPEED = 1.5;

function firstHit(from: Vec3, to: Vec3, boxes: Box[]): { t: number; box: Box } | null {
  let best: { t: number; box: Box } | null = null;
  for (const box of boxes) {
    const t = segmentBox(from, to, box);
    if (t !== null && (!best || t < best.t)) best = { t, box };
  }
  return best;
}

export const clearLine = (from: Vec3, to: Vec3, boxes: Box[]): boolean => !firstHit(from, to, boxes);

export function bodyPoints(feet: Vec3, crouched: boolean, lyingYaw?: number): { eye: Vec3; chest: Vec3 } {
  if (lyingYaw !== undefined) {
    return {
      eye: { ...feet, y: feet.y + EYE.prone },
      chest: { x: feet.x + Math.sin(lyingYaw) * PRONE.chest, y: feet.y + PRONE.bodyY, z: feet.z + Math.cos(lyingYaw) * PRONE.chest },
    };
  }
  const height = crouched ? HEIGHT.crouch : HEIGHT.stand;
  return {
    eye: { ...feet, y: feet.y + (crouched ? EYE.crouch : EYE.stand) },
    chest: { ...feet, y: feet.y + height * 0.55 },
  };
}

/**
 * One step of flight, with a bounce if something is in the way. Returns the face it bounced off, if any.
 * Shared by grenades, thrown items and their landing marks.
 */
export function move(g: { pos: Vec3; vel: Vec3 }, near: Near, dt: number): Vec3 | null {
  g.vel.y -= THROW_GRAVITY * dt;
  const to = { x: g.pos.x + g.vel.x * dt, y: g.pos.y + g.vel.y * dt, z: g.pos.z + g.vel.z * dt };
  const hit = firstHit(g.pos, to, near(g.pos, to));
  if (!hit) {
    g.pos = to;
    return null;
  }
  const at = { x: g.pos.x + (to.x - g.pos.x) * hit.t, y: g.pos.y + (to.y - g.pos.y) * hit.t, z: g.pos.z + (to.z - g.pos.z) * hit.t };
  const n = faceNormal(at, hit.box);
  const into = g.vel.x * n.x + g.vel.y * n.y + g.vel.z * n.z;
  for (const k of ['x', 'y', 'z'] as const) {
    const normalPart = into * n[k];
    g.vel[k] = (g.vel[k] - normalPart) * FRICTION - normalPart * RESTITUTION;
    g.pos[k] = at[k] + n[k] * SKIN;
  }
  return n;
}

export const launch = (def: { throwSpeed: number }, dir: Vec3): Vec3 => ({ x: dir.x * def.throwSpeed, y: dir.y * def.throwSpeed, z: dir.z * def.throwSpeed });

/** What an aimed throw shows: the flight up to where it first lands, and the surface it lands on. */
export interface Aim {
  flight: Vec3[];
  /** which way that surface faces; null: nothing is touched, so it ends in the air */
  face: Vec3 | null;
}

/** the whole flight until the fuse runs out, and where in it something was first touched */
function fly(def: GrenadeDef, from: Vec3, dir: Vec3, near: Near, dt: number): { path: Vec3[]; first: { at: number; face: Vec3 } | null } {
  const g = { pos: { ...from }, vel: launch(def, dir) };
  const path = [g.pos];
  let first: { at: number; face: Vec3 } | null = null;
  for (let t = 0; t < def.fuseSec - 1e-9; t += dt) {
    const face = move(g, near, dt);
    if (face) first ??= { at: path.length, face };
    path.push({ ...g.pos });
  }
  return { path, first };
}

/** Where a grenade thrown now would fly until its fuse runs out. The last point is where it goes off. */
export const predictPath = (def: GrenadeDef, from: Vec3, dir: Vec3, near: Near, dt = 1 / TICK_HZ): Vec3[] => fly(def, from, dir, near, dt).path;

export function predictAim(def: GrenadeDef, from: Vec3, dir: Vec3, near: Near): Aim {
  const { path, first } = fly(def, from, dir, near, 1 / TICK_HZ);
  return first ? { flight: path.slice(0, first.at + 1), face: first.face } : { flight: path, face: null };
}

export function createGrenades(boxes: Box[]) {
  let live: Live[] = [];
  let nextId = 1;
  const near = createBoxIndex(boxes);

  return {
    throw(owner: PlayerId, def: GrenadeDef, from: Vec3, dir: Vec3): void {
      live.push({ id: nextId++, owner, def, pos: { ...from }, vel: launch(def, dir), fuse: def.fuseSec });
    },
    /** Moves every grenade, and returns the ones whose fuse ran out. `knock` hears each hard bounce. */
    tick(dt: number, knock?: (kind: string, pos: Vec3) => void): { owner: PlayerId; def: GrenadeDef; pos: Vec3 }[] {
      for (const g of live) {
        const { x, y, z } = g.vel;
        const n = move(g, near, dt);
        if (n && -(x * n.x + y * n.y + z * n.z) > KNOCK_SPEED) knock?.(g.def.id, { ...g.pos });
        g.fuse -= dt;
      }
      const done = live.filter((g) => g.fuse <= 1e-9);
      live = live.filter((g) => g.fuse > 1e-9);
      return done;
    },
    list: () => live.map((g) => ({ id: g.id, kind: g.def.id, pos: { ...g.pos } })),
  };
}
