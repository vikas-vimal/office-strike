import { expect, it } from 'vitest';
import { createViewClock } from '../../src/client/viewClock';

/** snapshots are made every 33.3 ms, and come as the host's timer lets them: up to 9 ms late */
function frames(late: (snap: number) => number, seconds = 4): number[] {
  const clock = createViewClock(60);
  const out: number[] = [];
  let snap = 0;
  for (let now = 0; now < seconds * 1000; now += 1000 / 120) {
    for (; snap * (1000 / 30) + late(snap) <= now; snap++) clock.note(snap * (1000 / 30), snap * (1000 / 30) + late(snap));
    out.push(clock.at(now));
  }
  return out;
}
const worstStep = (times: number[]) => Math.max(...times.slice(1).map((t, i) => Math.abs(t - times[i]! - 1000 / 120)).slice(120));

it('runs evenly however unevenly the snapshots arrive', () => {
  expect(worstStep(frames((n) => (n % 4 === 3 ? 9 : 0)))).toBeLessThan(1.5);
});

it('stays the delay behind the host', () => {
  const times = frames(() => 5);
  expect(times.at(-1)!).toBeCloseTo((times.length - 1) * (1000 / 120) - 5 - 60, 0);
});

it('jumps to the right time when the host has paused', () => {
  const clock = createViewClock(60);
  clock.note(1000, 1000);
  clock.note(2000, 9000); // the host's tab was held up
  expect(clock.at(9000)).toBeCloseTo(1940, 0);
});

it('reads nothing before the first snapshot', () => {
  expect(createViewClock(60).at(123)).toBe(0);
});
