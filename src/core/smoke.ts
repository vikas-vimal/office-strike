/** Smoke clouds: they hide what is behind them, and do nothing else. */
import type { Vec3 } from './types';

export interface Cloud { id: number; pos: Vec3; radius: number; left: number }

/** True when the straight line between two points passes inside any cloud, or starts or ends in one. */
export function throughSmoke(from: Vec3, to: Vec3, clouds: readonly Pick<Cloud, 'pos' | 'radius'>[]): boolean {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const length = dx * dx + dy * dy + dz * dz;
  return clouds.some(({ pos, radius }) => {
    // how far along the line the point nearest the centre is
    const along = (pos.x - from.x) * dx + (pos.y - from.y) * dy + (pos.z - from.z) * dz;
    const t = length ? Math.max(0, Math.min(1, along / length)) : 0;
    return Math.hypot(from.x + dx * t - pos.x, from.y + dy * t - pos.y, from.z + dz * t - pos.z) < radius;
  });
}
