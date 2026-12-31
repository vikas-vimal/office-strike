/** Whether to throw a grenade at a place, and which one. */
import type { Vec3 } from '../../core/types';
import { NEVER_THROWN, THROW_RANGE, USUAL_RANGE } from '../grenadeSense';
import { distance } from '../senses';
import type { Lob, Situation } from './types';

/** between two grenades, so one bot does not throw all it has at once */
const GAP_SEC = 8;

export function chooseGrenade({ me, memory, now, random }: Situation, at: Vec3, chance: number): Lob | undefined {
  if (now - memory.lastGrenade < GAP_SEC || me.throwWait > 0) return undefined;
  const away = distance(me.pos, at);
  const fitting = Object.entries(me.grenades)
    .filter(([kind, left]) => {
      const [near, far] = THROW_RANGE[kind] ?? USUAL_RANGE;
      return !NEVER_THROWN.has(kind) && left > 0 && away > near && away < far;
    })
    .map(([kind]) => kind);
  if (!fitting.length || random() >= chance) return undefined;
  memory.lastGrenade = now;
  return { kind: 'grenade', id: fitting[Math.floor(random() * fitting.length)]!, at: { ...at } };
}
