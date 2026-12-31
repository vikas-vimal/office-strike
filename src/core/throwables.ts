/**
 * Things thrown by hand that hurt only by hitting someone. They fly like grenades, hurt on a direct hit
 * before touching anything else, then lie where they fall until somebody walks over them.
 */
import { createArena } from './arena';
import { createBoxIndex, type Near } from './boxIndex';
import { TICK_HZ } from './constants';
import { launch, move, type Aim } from './grenades';
import { segmentPlayer } from './hit';
import type { Box, ItemSnapshot, PlayerId, Vec3 } from './types';

/** Everything that makes one item different from another. A new item needs only this. */
export interface ThrowableDef {
  id: string;
  name: string;
  damage: number;
  throwSpeed: number;
  /** how many a player has at spawn */
  start: number;
  /** the noise it makes where it first lands: a name the client knows how to play */
  sound: 'thud' | 'quack';
  /** longest side as drawn, in metres */
  size: number;
  /** drawn from `models/<model>.glb`, or as a plain block when there is no model */
  model?: string;
  block?: { size: [number, number, number]; color: number };
}
export interface Throwables { all(): ThrowableDef[]; get(id: string): ThrowableDef }
export interface Target { id: PlayerId; pos: Vec3; crouched: boolean; lyingYaw?: number }
/** the first thing a thrown item touched; `target` is set when that was a player */
export interface Strike { owner: PlayerId; def: ThrowableDef; pos: Vec3; target?: PlayerId }
interface Item { id: number; owner: PlayerId; def: ThrowableDef; pos: Vec3; vel: Vec3; armed: boolean; age: number; restedAtMs: number | null }

const LIFE_MS = 60_000;
/** most items out in the map at once; the oldest goes first */
const MAX_ABOUT = 60;
/** slower than this on flat ground, it stops */
const REST_SPEED = 1.2;
const MAX_FLIGHT_SEC = 8;
const REACH_M = 0.9;
const REACH_UP_M = 1.2;
const EDGE_M = 0.2;
/** how much speed is left, turned back, after hitting a body */
const REBOUND = 0.15;
const UP_ENOUGH = 0.5;
/** items are not round: each bounce takes this much of the speed, so they stop near where they land */
const BOUNCE_KEEPS = 0.5;

/** Where an item thrown now would fly, up to the first thing it touches, and which way that faces. */
export function aimThrow(def: ThrowableDef, from: Vec3, dir: Vec3, near: Near, dt = 1 / TICK_HZ): Aim {
  const flying = { pos: { ...from }, vel: launch(def, dir) };
  const path = [flying.pos];
  for (let t = 0; t < MAX_FLIGHT_SEC; t += dt) {
    const face = move(flying, near, dt);
    path.push({ ...flying.pos });
    if (face) return { flight: path, face };
  }
  return { flight: path, face: null };
}

export const predictThrow = (...throwing: Parameters<typeof aimThrow>): Vec3[] => aimThrow(...throwing).flight;

export function createItems(boxes: Box[]) {
  let items: Item[] = [];
  let nextId = 1;
  const near = createBoxIndex(boxes);
  const keepIn = createArena(boxes);

  function firstTarget(item: Item, from: Vec3, to: Vec3, targets: Target[]): { id: PlayerId; t: number } | undefined {
    let first: { id: PlayerId; t: number } | undefined;
    for (const target of targets) {
      if (target.id === item.owner) continue;
      const hit = segmentPlayer(from, to, target.pos, target.crouched, target.lyingYaw);
      if (hit && (!first || hit.t < first.t)) first = { id: target.id, t: hit.t };
    }
    return first;
  }

  function fly(item: Item, dt: number, timeMs: number, targets: Target[]): Strike | undefined {
    const from = item.pos;
    const next = { pos: { ...item.pos }, vel: { ...item.vel } };
    const face = move(next, near, dt);
    item.age += dt;
    const hit = item.armed ? firstTarget(item, from, next.pos, targets) : undefined;
    if (hit) {
      item.armed = false;
      item.pos = { x: from.x + (next.pos.x - from.x) * hit.t, y: from.y + (next.pos.y - from.y) * hit.t, z: from.z + (next.pos.z - from.z) * hit.t };
      item.vel = { x: -item.vel.x * REBOUND, y: 0, z: -item.vel.z * REBOUND };
      return { owner: item.owner, def: item.def, pos: item.pos, target: hit.id };
    }
    item.pos = keepIn(next.pos, EDGE_M);
    const keeps = face ? BOUNCE_KEEPS : 1;
    item.vel = { x: next.vel.x * keeps, y: next.vel.y * keeps, z: next.vel.z * keeps };
    const slow = face && face.y > UP_ENOUGH && Math.hypot(item.vel.x, item.vel.y, item.vel.z) < REST_SPEED;
    if (slow || item.age > MAX_FLIGHT_SEC) item.restedAtMs = timeMs;
    if (!face || !item.armed) return undefined;
    item.armed = false;
    return { owner: item.owner, def: item.def, pos: item.pos };
  }

  return {
    throw(owner: PlayerId, def: ThrowableDef, from: Vec3, dir: Vec3): void {
      const item: Item = { id: nextId++, owner, def, pos: { ...from }, vel: launch(def, dir), armed: true, age: 0, restedAtMs: null };
      items = [...items, item].slice(-MAX_ABOUT);
    },
    /** Moves everything in the air one tick, drops what has lain too long, and returns what was struck. */
    step(dt: number, timeMs: number, targets: Target[]): Strike[] {
      const strikes: Strike[] = [];
      for (const item of items) {
        if (item.restedAtMs !== null) continue;
        const strike = fly(item, dt, timeMs, targets);
        if (strike) strikes.push(strike);
      }
      items = items.filter((i) => i.restedAtMs === null || timeMs - i.restedAtMs < LIFE_MS);
      return strikes;
    },
    /** Removes up to `room` items lying within reach of someone's feet, and returns their kinds. */
    take(feet: Vec3, room: number): string[] {
      const found = items
        .filter((i) => i.restedAtMs !== null && Math.hypot(i.pos.x - feet.x, i.pos.z - feet.z) <= REACH_M && Math.abs(i.pos.y - feet.y) < REACH_UP_M)
        .slice(0, Math.max(0, room));
      if (found.length) items = items.filter((i) => !found.includes(i));
      return found.map((i) => i.def.id);
    },
    list: (): ItemSnapshot[] => items.map((i) => ({ id: i.id, kind: i.def.id, pos: { ...i.pos }, lying: i.restedAtMs !== null })),
  };
}
