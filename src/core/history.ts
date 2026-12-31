import type { Vec3 } from './types';

export interface Pose { timeMs: number; pos: Vec3; crouched: boolean; yaw: number; prone: boolean }
const KEEP_MS = 250;

export function createHistory() {
  let poses: Pose[] = [];
  return {
    push(pose: Pose): void {
      poses.push(pose);
      poses = poses.filter((p) => p.timeMs >= pose.timeMs - KEEP_MS);
    },
    /** latest pose at or before the time, else the oldest kept */
    at(timeMs: number): Pose | undefined {
      return poses.findLast((p) => p.timeMs <= timeMs + 0.5) ?? poses[0];
    },
    clear(): void {
      poses = [];
    },
  };
}
