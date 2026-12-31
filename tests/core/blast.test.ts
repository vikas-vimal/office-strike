import { describe, expect, it } from 'vitest';
import { flash } from '../../src/content/grenades/flash';
import { frag } from '../../src/content/grenades/frag';
import type { BurstContext } from '../../src/core/grenades';

/** player 'a' stands `metres` from a grenade going off with nothing in between, and looks at it unless told otherwise */
function burstAt(def: typeof frag, metres: number, { owner = 'b', yaw = Math.PI } = {}) {
  const hurt: number[] = [];
  const blind: { seconds: number; strength: number }[] = [];
  const point = { x: 0, y: 1, z: -metres };
  const context: BurstContext = {
    pos: { x: 0, y: 1, z: 0 },
    owner,
    players: [{ id: 'a', feet: { ...point, y: 0 }, eye: point, chest: point, yaw, pitch: 0 }],
    clear: () => true,
    damage: (_id, amount) => hurt.push(amount),
    flash: (_id, seconds, strength) => blind.push({ seconds, strength }),
    smoke: () => {},
  };
  def.burst(context);
  return { hurt, blind };
}

describe('blast reach (50% wider than the first version: 7 m and 25 m)', () => {
  it('a damage grenade hurts out to 10.5 m', () => {
    expect(burstAt(frag, 5).hurt).toEqual([58]);
    expect(burstAt(frag, 10).hurt).toHaveLength(1);
    expect(burstAt(frag, 11).hurt).toEqual([]);
  });
  it('a flash still reaches enemies at 30 m, and not past 37.5 m', () => {
    expect(burstAt(flash, 30).blind).toHaveLength(1);
    expect(burstAt(flash, 38).blind).toEqual([]);
  });
});

describe('how hard a flash hits', () => {
  const thrower = { owner: 'a' };
  it('blinds fully at your own feet', () => {
    expect(burstAt(flash, 2, thrower).blind).toEqual([{ seconds: 3.5, strength: 1 }]);
  });
  it('blinds an enemy fully within 15 m', () => {
    expect(burstAt(flash, 14).blind).toEqual([{ seconds: 3.5, strength: 1 }]);
  });
  it('only dazzles an enemy far away, and for less time', () => {
    const [far] = burstAt(flash, 30).blind;
    expect(far!.strength).toBeCloseTo(1 / 3, 2);
    expect(far!.seconds).toBeCloseTo(3.5 / 3, 2);
  });
  it('leaves you alone when you throw it far away', () => {
    expect(burstAt(flash, 20, thrower).blind).toEqual([]);
    expect(burstAt(flash, 30, thrower).blind).toEqual([]);
  });
  it('still catches you when you throw it short', () => {
    expect(burstAt(flash, 14, thrower).blind[0]!.strength).toBeCloseTo(0.5, 2);
  });
  it('barely touches someone looking away', () => {
    expect(burstAt(flash, 5, { yaw: 0 }).blind[0]!.strength).toBeCloseTo(0.25, 2);
    expect(burstAt(flash, 25, { yaw: 0 }).blind).toEqual([]);
  });
});
