/** Segment tests. Each returns how far along from→to (0..1) the first hit is, or null. */
import { HEAD_RADIUS, HEIGHT, PLAYER_RADIUS, PRONE } from './constants';
import type { Box, Vec3 } from './types';

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function segmentBox(from: Vec3, to: Vec3, box: Box): number | null {
  let enter = 0;
  let exit = 1;
  for (const k of ['x', 'y', 'z'] as const) {
    const delta = to[k] - from[k];
    const min = box.center[k] - box.size[k] / 2;
    const max = box.center[k] + box.size[k] / 2;
    if (delta === 0) {
      if (from[k] < min || from[k] > max) return null;
      continue;
    }
    const a = (min - from[k]) / delta;
    const b = (max - from[k]) / delta;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (enter > exit) return null;
  }
  return enter;
}

/** Closest approach between the bullet path and the capsule of `radius` around the line base→end. */
function segmentCapsule(from: Vec3, to: Vec3, base: Vec3, end: Vec3, radius: number): number | null {
  const d = sub(to, from);
  const axis = sub(end, base);
  const r = sub(from, base);
  const a = dot(d, d);
  const e = dot(axis, axis);
  const f = dot(axis, r);
  const c = dot(d, r);
  const b = dot(d, axis);
  const denom = a * e - b * b;
  let s = denom > 1e-9 ? clamp01((b * f - c * e) / denom) : 0;
  const t = e > 1e-9 ? clamp01((b * s + f) / e) : 0;
  s = a > 1e-9 ? clamp01((b * t - c) / a) : 0;
  const gap = sub({ x: from.x + d.x * s, y: from.y + d.y * s, z: from.z + d.z * s }, { x: base.x + axis.x * t, y: base.y + axis.y * t, z: base.z + axis.z * t });
  return dot(gap, gap) <= radius * radius ? s : null;
}

/** `lyingYaw` given means the player is prone, facing that way, with the body behind `feet`; then the part reached first is hit. */
export function segmentPlayer(from: Vec3, to: Vec3, feet: Vec3, crouched: boolean, lyingYaw?: number): { t: number; head: boolean } | null {
  const up = (y: number): Vec3 => ({ x: feet.x, y: feet.y + y, z: feet.z });
  const behind = (m: number): Vec3 => ({ x: feet.x + Math.sin(lyingYaw!) * m, y: feet.y + PRONE.bodyY, z: feet.z + Math.cos(lyingYaw!) * m });
  const height = crouched ? HEIGHT.crouch : HEIGHT.stand;
  const headAt = up(lyingYaw === undefined ? height - HEAD_RADIUS : PRONE.headY);
  const head = segmentCapsule(from, to, headAt, headAt, HEAD_RADIUS);
  if (head !== null && lyingYaw === undefined) return { t: head, head: true };
  const body = lyingYaw === undefined
    ? segmentCapsule(from, to, up(PLAYER_RADIUS), up(height - 2 * HEAD_RADIUS - PLAYER_RADIUS), PLAYER_RADIUS)
    : segmentCapsule(from, to, behind(PRONE.bodyFrom), behind(PRONE.bodyTo), PRONE.bodyRadius);
  if (head !== null && (body === null || head <= body)) return { t: head, head: true };
  return body === null ? null : { t: body, head: false };
}

/** Outward direction of the box face nearest to a point on its surface. */
export function faceNormal(point: Vec3, box: Box): Vec3 {
  let best: Vec3 = { x: 0, y: 1, z: 0 };
  let gap = Infinity;
  for (const k of ['x', 'y', 'z'] as const) {
    for (const side of [-1, 1]) {
      const distance = Math.abs(point[k] - (box.center[k] + (side * box.size[k]) / 2));
      if (distance < gap) {
        gap = distance;
        best = { x: 0, y: 0, z: 0, [k]: side };
      }
    }
  }
  return best;
}
