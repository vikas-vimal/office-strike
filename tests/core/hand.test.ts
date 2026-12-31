import { beforeAll, describe, expect, it } from 'vitest';
import { grenades } from '../../src/content/grenades';
import { inPlay } from '../../src/content/throwables';
import { weapons } from '../../src/content/weapons';
import { handKinds } from '../../src/core/hand';
import { createMatch } from '../../src/core/match';
import { createMover, type Mover } from '../../src/core/movement';
import type { MatchEvent } from '../../src/core/types';
import { parseClientMsg } from '../../src/protocol/validate';
import { cmd, flatMap } from '../helpers';

const HANDS = weapons.all().length;
let mover: Mover;
beforeAll(async () => { mover = await createMover(flatMap); });

function setup() {
  const match = createMatch({ map: flatMap, mover, weapons, grenades, throwables: inPlay, random: () => 0 });
  match.addPlayer('a', 'A');
  let seq = 0;
  const events: MatchEvent[] = [];
  const ticks = (n: number, input: Parameters<typeof cmd>[0] = {}) => {
    for (let i = 0; i < n; i++) {
      match.applyInput('a', cmd({ slot: HANDS, ...input, seq: ++seq }));
      events.push(...match.tick(1 / 60));
    }
  };
  const me = () => match.snapshot().players[0]!;
  return { ticks, me, events };
}

describe('the hand after the guns', () => {
  it('lists throwables first, then the grenades still left', () => {
    expect(handKinds(['frag', 'flash'], { frag: 1, flash: 0 }, ['duck', 'duck'])).toEqual(['duck', 'frag']);
    expect(handKinds(['frag', 'flash'], {}, [])).toEqual([]);
  });
  it('holds the damage grenade first, or the one chosen', () => {
    const s = setup();
    s.ticks(1);
    expect([s.me().weapon, s.me().ammo]).toEqual(['frag', 3]);
    s.ticks(1, { item: 'flash' });
    expect(s.me().weapon).toBe('flash');
  });
  it('moves to the other grenade when one kind runs out, and is empty when both are gone', () => {
    const s = setup();
    for (let i = 0; i < 3; i++) s.ticks(121, { grenade: 'frag', pitch: 1 });
    s.ticks(1, { item: 'frag' });
    expect(s.me().weapon).toBe('flash');
    for (let i = 0; i < 3; i++) { s.ticks(1, { grenade: 'flash', pitch: 1 }); s.ticks(121); }
    for (let i = 0; i < 2; i++) { s.ticks(1, { grenade: 'smoke', pitch: 1 }); s.ticks(121); }
    expect(s.me().weapon).toBe('');
  });
});

describe('funny items are switched off', () => {
  it('nobody spawns with one', () => {
    const s = setup();
    s.ticks(1);
    expect(s.me().items).toEqual([]);
  });
  it('the host still accepts a grenade as the thing in hand', () => {
    const msg = parseClientMsg(JSON.stringify({ t: 'input', cmds: [cmd({ item: 'flash' })] }));
    expect(msg?.t === 'input' && msg.cmds[0]!.item).toBe('flash');
  });
});
