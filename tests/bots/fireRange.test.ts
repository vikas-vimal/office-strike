import { beforeAll, describe, expect, it } from 'vitest';
import { engage } from '../../src/bots/behaviours/engage';
import type { Situation } from '../../src/bots/behaviours/types';
import { createMemory, distance, look, type Contact } from '../../src/bots/senses';
import { difficulties } from '../../src/content/difficulties';
import { weapons } from '../../src/content/weapons';
import { createMover, type Mover } from '../../src/core/movement';
import type { PlayerSnapshot, Snapshot } from '../../src/core/types';
import { cmd } from '../helpers';
import { botMatch, yard } from './helpers';

const medium = difficulties.get('medium');
const high = difficulties.get('high');

/** one bot at the middle, thinking about one enemy it can see straight ahead */
function facing(away: number, { skill = medium, marksman = false, empty = [] as number[], hitAgo = null as number | null, roll = 0.5 } = {}) {
  const now = 100;
  const at = { x: 0, y: 0, z: -away };
  const memory = createMemory();
  const contact: Contact = { id: 'me', pos: at, vel: { x: 0, y: 0, z: 0 }, crouched: false, headOnly: false, visible: true, seenAt: now, since: now - 5 };
  memory.contacts.set('me', contact);
  if (hitAgo !== null) memory.threat = { id: 'me', pos: at, at: now - hitAgo };
  const me = { id: 'bot:1', pos: { x: 0, y: 0, z: 0 }, health: 100, reloading: false, weapon: 'rifle', items: [], grenades: { frag: 3, flash: 3 }, throwWait: 0 };
  const situation = { me, now, skill, marksman, memory, random: () => roll, weapons: weapons.all(), empty: new Set(empty), idle: false, places: { spawns: [], high: [] }, straight: () => true } as unknown as Situation;
  const behaviour = engage();
  const urge = behaviour.urge(situation);
  const plan = behaviour.act(situation);
  return { urge, plan, gun: weapons.all()[plan.slot!]!.id, at };
}

describe('how far off a Medium bot opens fire', () => {
  const near = medium.fireRange;
  const scoped = medium.fireRange * medium.scopeReach;

  it('fires the rifle inside its close radius', () => {
    const d = facing(near - 5);
    expect(d.plan.target).toBe('me');
    expect(d.gun).toBe('rifle');
  });

  it('a bot that started with the sniper uses it from there to three times as far', () => {
    for (const away of [near + 5, scoped - 5]) {
      const d = facing(away, { marksman: true });
      expect(d.plan.target).toBe('me');
      expect(d.gun).toBe('sniper');
    }
    expect(medium.scopeReach).toBe(3);
  });

  it('any other bot waits for the close radius, though it carries a sniper too', () => {
    const d = facing(near + 5);
    expect(d.plan.target).toBeUndefined();
    expect(d.plan.goTo).toEqual(d.at);
  });

  it('holds fire beyond that and closes in', () => {
    const d = facing(scoped + 8, { marksman: true });
    expect(d.plan.target).toBeUndefined();
    expect(d.plan.goTo).toEqual(d.at);
    expect(d.plan.look).toBeDefined();
  });

  it('closes in when the sniper is out of rounds', () => {
    const d = facing(near + 15, { marksman: true, empty: [1] });
    expect(d.plan.target).toBeUndefined();
    expect(d.plan.goTo).toEqual(d.at);
  });

  it('lets a low or empty bot go for a bag before it chases someone out of reach', () => {
    expect(facing(near - 5).urge).toBeGreaterThan(60); // the urge to restock is 60
    const far = facing(scoped + 8).urge;
    expect(far).toBeGreaterThan(50); // and to hunt, 50
    expect(far).toBeLessThan(60);
  });

  it('fires back for a while at whoever hits it from out of reach', () => {
    expect(facing(scoped + 8, { hitAgo: 1 }).plan.target).toBe('me');
    expect(facing(scoped + 8, { hitAgo: medium.answerSec + 1 }).plan.target).toBeUndefined();
  });

  it('throws no grenade past its close radius', () => {
    expect(facing(near + 3, { roll: 0 }).plan.lob).toBeUndefined();
    expect(facing(near - 3, { roll: 0 }).plan.lob).toBeDefined();
  });

  it('High has no such limit', () => {
    expect(facing(140, { skill: high }).plan.target).toBe('me');
    expect(facing(28, { skill: high, roll: 0 }).plan.lob).toBeDefined();
  });
});

describe('in a match', () => {
  const flat = yard([], [{ x: 0, y: 0, z: 0 }], 260);
  let mover: Mover;
  beforeAll(async () => { mover = await createMover(flat); });

  it('a Medium bot walks up to a far enemy and every shot is from within reach', () => {
    const map = { ...flat, spawns: [{ x: 0, y: 0, z: -88 }] };
    const m = botMatch(map, mover, { level: 'medium', size: 2 });
    m.match.addPlayer('me', 'me');
    map.spawns[0] = { x: 0, y: 0, z: 0 };
    m.crew.fill(1);
    const shots: { weapon: string; away: number }[] = [];
    let closest = 88;
    for (let seq = 1; seq <= 12 * 60; seq++) {
      m.match.applyInput('me', cmd({ seq, moveX: seq < 20 ? 1 : 0 }));
      const events = m.tick();
      const [person, bot] = ['me', 'bot:1'].map((id) => m.players().find((p) => p.id === id)!);
      if (!person!.alive) break;
      closest = Math.min(closest, distance(person!.pos, bot!.pos));
      for (const e of events) if (e.type === 'shot' && e.by !== 'me') shots.push({ weapon: e.weapon, away: distance(e.pos, person!.pos) });
    }
    expect(closest).toBeLessThan(75);
    expect(shots.length).toBeGreaterThan(0);
    for (const s of shots) expect(s.away).toBeLessThan((s.weapon === 'sniper' ? 75 : 25) + 2);
  });
});

describe('smoke', () => {
  it('hides a player in the open once a cloud lies between', () => {
    const me = { id: 'bot:1', pos: { x: 0, y: 0, z: 0 }, yaw: 0, crouched: false, alive: true } as unknown as PlayerSnapshot;
    const them = { ...me, id: 'me', pos: { x: 0, y: 0, z: -20 } };
    const snap = { players: [me, them], bags: [], grenades: [], smokes: [] } as unknown as Snapshot;
    const memory = createMemory();
    const looker = { skill: high, clear: () => true, noticeable: () => true };
    look(memory, me, snap, 100, looker);
    expect(memory.contacts.get('me')?.visible).toBe(true);
    look(memory, me, { ...snap, smokes: [{ id: 1, pos: { x: 0, y: 1, z: -10 }, radius: 5, left: 15 }] }, 100.1, looker);
    expect(memory.contacts.get('me')?.visible).toBe(false);
  });
});
