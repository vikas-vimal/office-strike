/** Whom the crosshair is on, so their name can be shown. Walls hide a player here as they do from bullets, and so does smoke. */
import { aimDir } from '../core/aim';
import type { Near } from '../core/boxIndex';
import { bodyPoints, clearLine } from '../core/grenades';
import { segmentPlayer } from '../core/hit';
import { throughSmoke, type Cloud } from '../core/smoke';
import type { PlayerId, PlayerSnapshot, Vec3 } from '../core/types';

/** farther than any map is wide */
const REACH_M = 500;
/** a name stays this long after the crosshair slips off, so it can be read on a moving player */
const HOLD_MS = 300;
type Smokes = readonly Pick<Cloud, 'pos' | 'radius'>[];

export function createAimTarget(near: Near) {
  let held: { id: PlayerId; until: number } | null = null;
  const clear = (from: Vec3, to: Vec3, smokes: Smokes) => !throughSmoke(from, to, smokes) && clearLine(from, to, near(from, to));

  /** `dir` is a unit direction, from `aimDir` */
  function under(eye: Vec3, dir: ReturnType<typeof aimDir>, others: PlayerSnapshot[], smokes: Smokes): PlayerSnapshot | null {
    const end = { x: eye.x + dir.x * REACH_M, y: eye.y + dir.y * REACH_M, z: eye.z + dir.z * REACH_M };
    let nearest: { player: PlayerSnapshot; t: number } | null = null;
    for (const player of others) {
      const hit = segmentPlayer(eye, end, player.pos, player.crouched);
      if (hit && (!nearest || hit.t < nearest.t)) nearest = { player, t: hit.t };
    }
    if (!nearest) return null;
    const point = { x: eye.x + dir.x * REACH_M * nearest.t, y: eye.y + dir.y * REACH_M * nearest.t, z: eye.z + dir.z * REACH_M * nearest.t };
    return clear(eye, point, smokes) ? nearest.player : null; // a wall before the nearest is before the rest too
  }

  const inSight = (eye: Vec3, p: PlayerSnapshot, smokes: Smokes): boolean => {
    const points = bodyPoints(p.pos, p.crouched);
    return clear(eye, points.eye, smokes) || clear(eye, points.chest, smokes);
  };

  return function aimedAt(eye: Vec3, dir: Vec3, players: PlayerSnapshot[], myId: PlayerId, nowMs: number, smokes: Smokes = []): PlayerSnapshot | null {
    const others = players.filter((p) => p.id !== myId && p.alive);
    const found = under(eye, dir, others, smokes);
    if (found) {
      held = { id: found.id, until: nowMs + HOLD_MS };
      return found;
    }
    const last = held && nowMs < held.until ? others.find((p) => p.id === held!.id) : undefined;
    if (last && inSight(eye, last, smokes)) return last;
    held = null;
    return null;
  };
}
