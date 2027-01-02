import { expect, it } from 'vitest';
import { PROPS } from '../../src/content/props';

/** the highest thing a bullet crossing the car at `x` would meet */
const topAt = (id: keyof typeof PROPS, x: number) =>
  Math.max(0, ...PROPS[id].solids.filter((s) => Math.abs(x - s.x) <= s.w / 2).map((s) => s.bottom + s.h));

it('lets a bullet pass over a bonnet that is lower than the roof', () => {
  const tops = Array.from({ length: 41 }, (_, i) => topAt('car-red', -1.9 + i * 0.095));
  expect(Math.min(...tops)).toBeLessThan(Math.max(...tops) * 0.7);
});
it('no longer makes the cargo truck one solid block', () => {
  expect(PROPS['truck-cargo'].solids.length).toBeGreaterThan(10);
});
