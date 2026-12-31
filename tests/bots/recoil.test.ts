import { expect, it } from 'vitest';
import { createBot, type Kit } from '../../src/bots/bot';
import { createPathFinder } from '../../src/bots/nav/findPath';
import { createWalkGrid } from '../../src/bots/nav/walkGrid';
import { createPlanner } from '../../src/bots/nav/walker';
import { difficulties } from '../../src/content/difficulties';
import { weapons } from '../../src/content/weapons';
import type { PlayerSnapshot, Snapshot } from '../../src/core/types';
import { yard } from './helpers';

const grid = createWalkGrid(yard().boxes);
const kit = { weapons: weapons.all(), planner: createPlanner(grid, createPathFinder(grid)) } as unknown as Kit;
const me = { id: 'bot:1', alive: true, pos: { x: 0, y: 0, z: 0 }, grounded: true, climb: null, crouched: false, weapon: 'rifle', ammo: 30 } as unknown as PlayerSnapshot;

it.each(difficulties.all())('a $name bot is kicked by its own shots, though it pulls back against part of it', (skill) => {
  const bot = createBot({ id: 'bot:1', skill, primary: 'rifle', kit, random: () => 0.5 });
  const level = bot.command(me, 0, 1 / 60)!.pitch;
  bot.hear({ type: 'shot', by: 'bot:1', weapon: 'rifle', pos: me.pos }, me, {} as Snapshot, 0);
  const kicked = bot.command(me, 0.05, 0.05)!.pitch - level;
  const full = (weapons.get('rifle').recoil.pattern[0]![0] * Math.PI) / 180;
  expect(kicked).toBeGreaterThan(0);
  expect(kicked).toBeLessThan(full);
});

it('sees a lying player and aims down at its chest', () => {
  // only low points can be seen, so standing-height sight checks find nothing
  const sees = { ...kit, clear: (_from: unknown, to: { y: number }) => to.y < 0.5, noticeable: () => true, places: { spawns: [], high: [] } } as unknown as Kit;
  const skill = { ...difficulties.get('high'), aimError: 0, aimSettled: 0, headShare: 0, lead: 0, grenadeChance: 0, itemChance: 0 };
  const bot = createBot({ id: 'bot:1', skill, primary: 'rifle', kit: sees, random: () => 0.5 });
  const self = { ...me, yaw: 0, health: 100, reserve: 90, reloading: false, items: [], grenades: { frag: 0, flash: 0 }, throwWait: 0 } as unknown as PlayerSnapshot;
  const lying = { id: 'them', alive: true, pos: { x: 0, y: 0, z: -10 }, yaw: 0, crouched: false, prone: true };
  bot.think({ players: [self, lying], bags: [], grenades: [] } as unknown as Snapshot, self, 0);
  let pitch = 0;
  for (let i = 1; i <= 60; i++) pitch = bot.command(self, i / 60, 1 / 60)!.pitch;
  // the chest is 0.9 m behind the head, which is towards the bot
  const height = 1.6 + Math.tan(pitch) * 9.1;
  expect(height).toBeGreaterThan(0);
  expect(height).toBeLessThan(0.5);
});
