import { expect, it } from 'vitest';
import type { PlayerSnapshot } from '../../src/core/types';
import { pack, unpack } from '../../src/net/codec';
import type { HostMsg } from '../../src/protocol/messages';

const player = (i: number): PlayerSnapshot => ({
  id: `player-${i}`, name: `Player ${i}`, teamId: `player-${i}`, pos: { x: 12.345678901 + i, y: 0, z: -7.000012345 * i }, velY: -0.16350000000000003, yaw: 1.2345678901, pitch: -0.000001, crouched: false, prone: false,
  grounded: true, climb: null, firingLeft: 0.2333333333, health: 100, alive: true, ammo: 30, reserve: 90, weapon: 'rifle', reloading: false, grenades: { frag: 3, flash: 3 }, throwWait: 0,
  items: ['banana', 'brick'], itemWait: 0, gunsEmpty: false, kills: 2, deaths: 1, lastSeq: 1234,
});
const snap: HostMsg = { t: 'snap', snap: { timeMs: 16666.666666666668, remainingSec: 583.3333333333334, grenades: [], thrown: [], bags: [], players: Array.from({ length: 15 }, (_, i) => player(i)) } };

it('sends a full match snapshot in under a fifth of the plain text size', async () => {
  const packed = await pack(snap);
  expect(packed.byteLength).toBeLessThan(JSON.stringify(snap).length / 5);
});
it('gives the same snapshot back, to a tenth of a millimetre', async () => {
  const back = await unpack(await pack(snap));
  if (back.t !== 'snap') throw new Error('not a snapshot');
  const [a, b] = [back.snap.players[3]!, player(3)];
  expect(a.pos.x).toBeCloseTo(b.pos.x, 4);
  expect(a.yaw).toBeCloseTo(b.yaw, 4);
  expect({ ...a, pos: 0, velY: 0, yaw: 0, pitch: 0, firingLeft: 0 }).toEqual({ ...b, pos: 0, velY: 0, yaw: 0, pitch: 0, firingLeft: 0 });
  expect(back.snap.players).toHaveLength(15);
});
it('keeps whole numbers and a finished clock exact', async () => {
  const back = await unpack(await pack({ t: 'snap', snap: { ...(snap as Extract<HostMsg, { t: 'snap' }>).snap, remainingSec: 0 } }));
  expect(back.t === 'snap' && back.snap.remainingSec).toBe(0);
});
it('reads plain text messages too', async () => {
  expect(await unpack('{"t":"full"}')).toEqual({ t: 'full' });
});
