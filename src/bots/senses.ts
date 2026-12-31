/**
 * What one bot knows. It learns only what a person at the same place would: what is in front of its eyes,
 * what it hears, and who just hit it. Nothing here reads through walls.
 */
import { EYE, HEAD_RADIUS, HEIGHT, PRONE } from '../core/constants';
import { bodyPoints } from '../core/grenades';
import { lyingYaw } from '../core/stance';
import type { PlayerId, PlayerSnapshot, Snapshot, Vec3 } from '../core/types';
import { DEADLY } from './grenadeSense';
import type { Sight } from './sight';
import type { Skill } from './skill';

export interface Contact {
  id: PlayerId;
  /** where it was last seen */
  pos: Vec3;
  vel: Vec3;
  crouched: boolean;
  /** set while it lies down: the way it faces */
  lyingYaw?: number;
  /** only the head shows above the cover */
  headOnly: boolean;
  visible: boolean;
  seenAt: number;
  /** since when it has been in view without a break */
  since: number;
}
export interface Heard { pos: Vec3; at: number }

export interface Memory {
  contacts: Map<PlayerId, Contact>;
  noise: Heard | null;
  /** the last one to hit this bot, and from where */
  threat: (Heard & { id: PlayerId }) | null;
  /** bags it has seen, by id */
  bags: Map<number, Vec3>;
  /** a live grenade in sight, close enough to matter */
  danger: Vec3 | null;
  blindUntil: number;
  /** when it last threw a grenade */
  lastGrenade: number;
}

/** an enemy this close is noticed even from behind */
const BEHIND_M = 4;
const DANGER_M = 9;
const BAG_SIGHT_M = 35;
const FASTEST = 12;

export const createMemory = (): Memory => ({ contacts: new Map(), noise: null, threat: null, bags: new Map(), danger: null, blindUntil: 0, lastGrenade: -Infinity });

export const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));
export const distance = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** the yaw that looks from one point towards another */
export const yawTowards = (from: Vec3, to: Vec3): number => Math.atan2(from.x - to.x, from.z - to.z);

export interface Looker { skill: Skill; clear: Sight; noticeable: (id: PlayerId) => boolean }

/** Updates what is in view. Called a few times a second. */
export function look(memory: Memory, me: PlayerSnapshot, snap: Snapshot, now: number, { skill, clear, noticeable }: Looker): void {
  const eye = { x: me.pos.x, y: me.pos.y + (me.crouched ? EYE.crouch : EYE.stand), z: me.pos.z };
  const blind = now < memory.blindUntil;
  const halfView = (skill.fovDeg * Math.PI) / 360;
  const inView = (pos: Vec3, reach: number) => {
    const away = distance(me.pos, pos);
    return away <= reach && (away <= BEHIND_M || Math.abs(wrap(yawTowards(me.pos, pos) - me.yaw)) <= halfView);
  };

  const present = new Set<PlayerId>();
  for (const other of snap.players) {
    if (other.id === me.id || !other.alive) continue;
    present.add(other.id);
    const known = memory.contacts.get(other.id);
    let headOnly = false;
    const lying = lyingYaw(other);
    let visible = !blind && noticeable(other.id) && inView(other.pos, skill.viewDistance);
    if (visible) {
      const { chest } = bodyPoints(other.pos, other.crouched, lying);
      if (!clear(eye, chest)) {
        const head = { x: other.pos.x, y: other.pos.y + (lying !== undefined ? PRONE.headY : (other.crouched ? HEIGHT.crouch : HEIGHT.stand) - HEAD_RADIUS), z: other.pos.z };
        visible = headOnly = clear(eye, head);
      }
    }
    if (!visible) {
      if (known) known.visible = false;
      continue;
    }
    const gap = known ? now - known.seenAt : Infinity;
    const vel = { x: 0, y: 0, z: 0 };
    if (known && gap > 0 && gap < 0.5) {
      for (const k of ['x', 'z'] as const) vel[k] = Math.max(-FASTEST, Math.min(FASTEST, (other.pos[k] - known.pos[k]) / gap));
    }
    memory.contacts.set(other.id, {
      id: other.id, pos: { ...other.pos }, vel, crouched: other.crouched, lyingYaw: lying, headOnly, visible: true,
      seenAt: now, since: known?.visible ? known.since : now,
    });
  }
  for (const id of memory.contacts.keys()) if (!present.has(id)) memory.contacts.delete(id);

  if (blind) return;
  const lying = new Set(snap.bags.map((b) => b.id));
  for (const id of memory.bags.keys()) if (!lying.has(id)) memory.bags.delete(id);
  for (const bag of snap.bags) {
    if (memory.bags.has(bag.id) || !inView(bag.pos, BAG_SIGHT_M)) continue;
    if (clear(eye, { ...bag.pos, y: bag.pos.y + 0.3 })) memory.bags.set(bag.id, { ...bag.pos });
  }
  memory.danger = snap.grenades.find((g) => DEADLY.has(g.kind) && inView(g.pos, DANGER_M) && clear(eye, g.pos))?.pos ?? null;
}
