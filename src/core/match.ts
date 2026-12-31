import { stepBullet, zeroPitch, type Projectile } from './ballistics';
import { ITEM_WAIT_SEC, LOOT_HEALTH, MATCH_SEC, MAX_HEALTH, MAX_ITEMS, MAX_REWIND_MS, RESPAWN_SEC, THROW_WAIT_SEC } from './constants';
import { createHistory } from './history';
import { createBoxIndex } from './boxIndex';
import { bulletDamage } from './damage';
import { bodyPoints, clearLine, createGrenades, type Grenades } from './grenades';
import { handKinds } from './hand';
import { faceNormal, segmentBox, segmentPlayer } from './hit';
import { createLoot, type Bag } from './loot';
import type { Mover } from './movement';
import type { Cloud } from './smoke';
import { pickSpawn } from './spawn';
import { createItems, type Throwables } from './throwables';
import { aimDir } from './aim';
import type { Body, InputCmd, MapDef, MatchEvent, PlayerId, Snapshot, Vec3, WeaponDef } from './types';

const INPUT_QUEUE_MAX = 6;
/** Above this backlog a player may use saved-up ticks to catch up. */
const INPUT_BACKLOG = 2;
const BULLET_LIFE_SEC = 3;
const BAG_MAX_MAGS = 2;
/** a cloud is centred this far above where its grenade went off */
const SMOKE_LIFT = 1;

interface Player {
  id: PlayerId;
  name: string;
  body: Body;
  yaw: number;
  pitch: number;
  health: number;
  alive: boolean;
  loadout: WeaponDef[];
  /** place of the weapon in hand; one past the last gun means a grenade or a throwable */
  slot: number;
  /** slot of the weapon chosen on the Play screen, in hand at every spawn */
  start: number;
  mags: number[];
  reserves: number[];
  triggerHeld: boolean;
  cooldowns: number[];
  reloadLeft: number;
  grenades: Record<string, number>;
  throwWait: number;
  items: string[];
  /** the grenade or throwable chosen for the hand */
  item: string;
  itemWait: number;
  respawnLeft: number;
  kills: number;
  deaths: number;
  lastSeq: number;
  queuedSeq: number;
  credit: number; // one per tick, spent per input, so nobody moves faster than time
  queue: InputCmd[];
  history: ReturnType<typeof createHistory>;
}
interface Bullet extends Projectile { owner: PlayerId; weapon: WeaponDef; from: Vec3; rewindMs: number; age: number }

/** Every weapon in the game. A player carries all of them; a slot is a weapon's place in `all()`. */
export interface Arsenal { get(id: string): WeaponDef; all(): WeaponDef[] }
export const DEFAULT_PRIMARY = 'rifle';
const UP: Vec3 = { x: 0, y: 1, z: 0 };

export interface MatchOptions { map: MapDef; mover: Mover; weapons: Arsenal; grenades: Grenades; throwables: Throwables; durationSec?: number; random?: () => number }
export type Match = ReturnType<typeof createMatch>;

export function createMatch({ map, mover, weapons, grenades, throwables, durationSec = MATCH_SEC, random }: MatchOptions) {
  const thrown = createGrenades(map.boxes);
  const items = createItems(map.boxes);
  const loot = createLoot();
  const near = createBoxIndex(map.boxes);
  const players = new Map<PlayerId, Player>();
  let bullets: Bullet[] = [];
  let smokes: Cloud[] = [];
  let nextSmokeId = 1;
  let timeMs = 0;
  let ended = false;

  const enemiesOf = (id: PlayerId): Vec3[] =>
    [...players.values()].filter((p) => p.alive && p.id !== id).map((p) => p.body.pos);

  function spawn(p: Player): void {
    p.body = { pos: pickSpawn(map.spawns, enemiesOf(p.id), random), velY: 0, crouched: false };
    p.health = MAX_HEALTH;
    p.alive = true;
    p.mags = p.loadout.map((w) => w.magSize);
    p.reserves = p.loadout.map((w) => w.reserve);
    p.slot = p.start;
    p.triggerHeld = false;
    p.cooldowns = p.loadout.map(() => 0);
    p.reloadLeft = 0;
    p.grenades = Object.fromEntries(grenades.all().map((g) => [g.id, g.perLife]));
    p.throwWait = 0;
    p.items = throwables.all().flatMap((t) => Array<string>(t.start).fill(t.id)).slice(0, MAX_ITEMS);
    p.item = '';
    p.itemWait = 0;
    p.history.clear();
    p.history.push({ timeMs, pos: p.body.pos, crouched: false });
  }

  /** the gun in hand, if it is a gun */
  const held = (p: Player): WeaponDef | undefined => p.loadout[p.slot];
  const holdsItems = (p: Player): boolean => p.slot === p.loadout.length;
  const itemInHand = (p: Player): string => {
    const kinds = handKinds(grenades.all().map((g) => g.id), p.grenades, p.items);
    return kinds.includes(p.item) ? p.item : (kinds[0] ?? '');
  };

  function throwGrenade(p: Player, cmd: InputCmd, events: MatchEvent[]): void {
    if (!p.grenades[cmd.grenade] || p.throwWait > 0) return;
    p.grenades[cmd.grenade]!--;
    p.throwWait = THROW_WAIT_SEC;
    const pos = bodyPoints(p.body.pos, p.body.crouched).eye;
    thrown.throw(p.id, grenades.get(cmd.grenade), pos, aimDir(cmd));
    events.push({ type: 'throw', by: p.id, kind: cmd.grenade, pos });
  }

  function throwItem(p: Player, cmd: InputCmd, events: MatchEvent[]): void {
    const at = p.items.indexOf(cmd.item);
    if (at < 0 || p.itemWait > 0) return;
    p.items.splice(at, 1);
    p.itemWait = ITEM_WAIT_SEC;
    const pos = bodyPoints(p.body.pos, p.body.crouched).eye;
    items.throw(p.id, throwables.get(cmd.item), pos, aimDir(cmd));
    events.push({ type: 'throw', by: p.id, kind: cmd.item, pos });
  }

  function flyItems(dt: number, events: MatchEvent[]): void {
    const targets = [...players.values()].filter((p) => p.alive).map((p) => ({ id: p.id, pos: p.body.pos, crouched: p.body.crouched }));
    for (const { owner, def, pos, target } of items.step(dt, timeMs, targets)) {
      events.push({ type: 'thump', kind: def.id, pos });
      const victim = target ? players.get(target) : undefined;
      if (victim?.alive) damage(victim, owner, def.damage, def.id, events);
    }
  }

  function burstGrenades(dt: number, events: MatchEvent[]): void {
    for (const { owner, def, pos } of thrown.tick(dt, (kind, pos) => events.push({ type: 'bounce', kind, pos }))) {
      events.push({ type: 'explode', kind: def.id, pos });
      def.burst({
        pos,
        owner,
        players: [...players.values()].filter((p) => p.alive).map((p) => ({
          id: p.id, feet: p.body.pos, yaw: p.yaw, pitch: p.pitch, ...bodyPoints(p.body.pos, p.body.crouched),
        })),
        clear: (from, to) => clearLine(from, to, near(from, to)),
        damage: (id, amount) => {
          const target = players.get(id);
          if (target?.alive && amount > 0) damage(target, owner, amount, def.id, events);
        },
        flash: (id, seconds, strength) => events.push({ type: 'flash', id, seconds, strength }),
        smoke: (radius, seconds) => smokes.push({ id: nextSmokeId++, pos: { x: pos.x, y: pos.y + SMOKE_LIFT, z: pos.z }, radius, left: seconds }),
      });
    }
  }

  function fire(p: Player, weapon: WeaponDef, cmd: InputCmd, events: MatchEvent[]): void {
    // the gun points a hair above the sight line, so the bullet meets it at the gun's zero distance
    const dir = aimDir({ yaw: cmd.yaw, pitch: cmd.pitch + zeroPitch(weapon) });
    const speed = weapon.muzzleSpeed;
    const pos = bodyPoints(p.body.pos, p.body.crouched).eye;
    bullets.push({
      owner: p.id,
      weapon,
      from: pos,
      pos,
      vel: { x: dir.x * speed, y: dir.y * speed, z: dir.z * speed },
      rewindMs: Math.min(MAX_REWIND_MS, Math.max(0, timeMs - cmd.viewTimeMs)),
      age: 0,
    });
    events.push({ type: 'shot', by: p.id, weapon: weapon.id, pos });
    p.mags[p.slot] = p.mags[p.slot]! - 1;
    p.cooldowns[p.slot] = p.cooldowns[p.slot]! + weapon.fireIntervalSec;
    if (p.mags[p.slot] === 0 && p.reserves[p.slot]! > 0) p.reloadLeft = weapon.reloadSec;
  }

  function updateWeapon(p: Player, cmds: InputCmd[], dt: number): void {
    const cmd = cmds.at(-1);
    if (cmd && cmd.slot !== p.slot && cmd.slot >= 0 && cmd.slot <= p.loadout.length) {
      p.slot = cmd.slot;
      p.reloadLeft = 0;
    }
    const gun = held(p);
    if (!gun) return;
    const mag = p.mags[p.slot]!;
    const spare = p.reserves[p.slot]!;
    if (p.reloadLeft > 0) {
      p.reloadLeft -= dt;
      if (p.reloadLeft > 1e-9) return;
      const moved = Math.min(gun.magSize - mag, spare);
      p.mags[p.slot] = mag + moved;
      p.reserves[p.slot] = spare - moved;
    } else if (spare > 0 && (mag === 0 || (mag < gun.magSize && cmds.some((c) => c.reload)))) {
      p.reloadLeft = gun.reloadSec;
    }
  }

  function pickUp(p: Player, bag: Bag, events: MatchEvent[]): void {
    p.reserves = p.reserves.map((left, slot) => left + (bag.mags[slot] ?? 0) * p.loadout[slot]!.magSize);
    for (const g of grenades.all()) {
      p.grenades[g.id] = Math.min(g.perLife, (p.grenades[g.id] ?? 0) + (bag.grenades[g.id] ?? 0));
    }
    const health = Math.min(MAX_HEALTH - p.health, bag.health);
    p.health += health;
    p.items = [...p.items, ...bag.items].slice(0, MAX_ITEMS);
    events.push({ type: 'loot', by: p.id, health });
  }

  function dropBag(p: Player): void {
    const mags = p.loadout.map((w, slot) => Math.min(BAG_MAX_MAGS, Math.ceil((p.mags[slot]! + p.reserves[slot]!) / w.magSize)));
    loot.drop({ pos: { ...p.body.pos }, mags, grenades: { ...p.grenades }, items: [...p.items], health: LOOT_HEALTH }, timeMs);
  }

  function updatePlayer(p: Player, dt: number, events: MatchEvent[]): void {
    p.credit = Math.min(INPUT_QUEUE_MAX, p.credit + 1);
    const count = Math.min(p.queue.length > INPUT_BACKLOG ? 2 : 1, p.credit);
    const cmds = p.queue.splice(0, count);
    p.credit -= cmds.length;
    const cmd = cmds.at(-1);
    if (cmd) {
      p.lastSeq = cmd.seq;
      p.item = cmd.item;
    }
    if (!p.alive) {
      p.respawnLeft -= dt;
      if (p.respawnLeft <= 1e-9) {
        spawn(p);
        events.push({ type: 'respawn', id: p.id });
      }
      return;
    }
    const shot = p.body.climb ? undefined : cmds.find((c) => c.fire); // hands are busy climbing
    // each gun keeps its own delay, so switching neither blocks the other gun nor skips the wait
    p.cooldowns = p.cooldowns.map((left, slot) => Math.max(shot && slot === p.slot ? -1e-9 : 0, left - dt));
    updateWeapon(p, cmds, dt);
    p.throwWait = p.throwWait - dt > 1e-9 ? p.throwWait - dt : 0;
    p.itemWait = p.itemWait - dt > 1e-9 ? p.itemWait - dt : 0;
    for (const c of cmds) {
      p.yaw = c.yaw;
      p.pitch = c.pitch;
      p.body = mover.step(p.body, c, dt);
    }
    p.history.push({ timeMs, pos: p.body.pos, crouched: p.body.crouched });
    const gun = held(p);
    const canPull = gun && (gun.automatic || !p.triggerHeld);
    if (shot && canPull && p.reloadLeft <= 0 && p.mags[p.slot]! > 0 && p.cooldowns[p.slot]! <= 1e-9) {
      fire(p, gun, shot, events);
      p.triggerHeld = true;
    }
    if (cmd && !cmd.fire) p.triggerHeld = false;
    const toss = cmds.find((c) => c.grenade);
    if (toss) throwGrenade(p, toss, events);
    const flick = p.body.climb ? undefined : cmds.find((c) => c.toss);
    if (flick && holdsItems(p)) throwItem(p, flick, events);
    for (const kind of items.take(p.body.pos, MAX_ITEMS - p.items.length)) {
      p.items.push(kind);
      events.push({ type: 'pickup', by: p.id, kind });
    }
    const bag = cmds.some((c) => c.use) ? loot.take(p.body.pos) : undefined;
    if (bag) pickUp(p, bag, events);
  }

  function damage(target: Player, by: PlayerId, amount: number, weapon: string, events: MatchEvent[]): void {
    target.health = Math.max(0, target.health - amount);
    events.push({ type: 'hit', by, on: target.id, damage: amount });
    if (target.health > 0) return;
    target.alive = false;
    target.deaths++;
    target.respawnLeft = RESPAWN_SEC;
    dropBag(target);
    const killer = players.get(by);
    if (killer && killer !== target) killer.kills++; // blowing yourself up earns nothing
    events.push({ type: 'kill', killer: by, victim: target.id, weapon });
  }

  const between = (a: Vec3, b: Vec3, t: number): Vec3 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });

  /** Moves a bullet one tick. Returns false when it is used up. */
  function updateBullet(b: Bullet, dt: number, events: MatchEvent[]): boolean {
    const next = stepBullet(b, b.weapon.dragK, dt);
    let nearest = Infinity;
    let wall: (typeof map.boxes)[number] | undefined;
    for (const box of near(b.pos, next.pos)) {
      const t = segmentBox(b.pos, next.pos, box);
      if (t !== null && t < nearest) {
        nearest = t;
        wall = box;
      }
    }
    let victim: { player: Player; head: boolean } | undefined;
    for (const p of players.values()) {
      if (!p.alive || p.id === b.owner) continue;
      const pose = p.history.at(timeMs - b.rewindMs);
      const hit = pose && segmentPlayer(b.pos, next.pos, pose.pos, pose.crouched);
      if (hit && hit.t < nearest) {
        nearest = hit.t;
        victim = { player: p, head: hit.head };
      }
    }
    const report = (pos: Vec3, surface: 'world' | 'player' | 'none', normal = UP) =>
      events.push({ type: 'impact', by: b.owner, from: b.from, pos, normal, surface });
    if (nearest !== Infinity) {
      const pos = between(b.pos, next.pos, nearest);
      if (victim) {
        report(pos, 'player');
        const flown = Math.hypot(pos.x - b.from.x, pos.y - b.from.y, pos.z - b.from.z);
        damage(victim.player, b.owner, bulletDamage(b.weapon, flown, victim.head), b.weapon.id, events);
      } else report(pos, 'world', faceNormal(pos, wall!));
      return false;
    }
    b.pos = next.pos;
    b.vel = next.vel;
    b.age += dt;
    if (b.age < BULLET_LIFE_SEC) return true;
    report(b.pos, 'none');
    return false;
  }

  /** what the screen shows for the thing in hand: rounds of a gun, or how many of a grenade or item */
  function inHand(p: Player): { weapon: string; ammo: number; reserve: number } {
    const gun = held(p);
    if (gun) return { weapon: gun.id, ammo: p.mags[p.slot]!, reserve: p.reserves[p.slot]! };
    const kind = itemInHand(p);
    const count = p.grenades[kind];
    if (count === undefined) return { weapon: kind, ammo: p.items.filter((i) => i === kind).length, reserve: p.items.length };
    return { weapon: kind, ammo: count, reserve: Object.values(p.grenades).reduce((sum, n) => sum + n, 0) };
  }

  return {
    addPlayer(id: PlayerId, name: string, primary = DEFAULT_PRIMARY): void {
      if (players.has(id)) return;
      const loadout = weapons.all();
      const start = loadout.indexOf(weapons.get(primary));
      const p: Player = {
        id, name, body: { pos: { x: 0, y: 0, z: 0 }, velY: 0, crouched: false }, yaw: 0, pitch: 0, health: 0,
        alive: false, loadout, slot: start, start, mags: [], reserves: [], triggerHeld: false, cooldowns: [], reloadLeft: 0, grenades: {}, throwWait: 0, items: [], item: '', itemWait: 0, respawnLeft: 0, kills: 0, deaths: 0, lastSeq: 0,
        queuedSeq: 0, credit: 0, queue: [], history: createHistory(),
      };
      spawn(p);
      players.set(id, p);
    },
    removePlayer(id: PlayerId): void {
      players.delete(id);
    },
    applyInput(id: PlayerId, cmd: InputCmd): void {
      const p = players.get(id);
      if (!p || cmd.seq <= p.queuedSeq) return;
      p.queuedSeq = cmd.seq;
      p.queue.push(cmd);
      if (p.queue.length <= INPUT_QUEUE_MAX) return;
      // drop the oldest movement, but never a tap: a shot or reload moves on to the next input
      const old = p.queue.shift()!;
      const next = p.queue[0]!;
      const item = old.toss && !next.toss ? old.item : next.item;
      p.queue[0] = { ...next, item, toss: next.toss || old.toss, fire: next.fire || old.fire, reload: next.reload || old.reload, grenade: next.grenade || old.grenade, use: next.use || old.use, jump: next.jump || old.jump };
    },
    tick(dt: number): MatchEvent[] {
      const events: MatchEvent[] = [];
      if (ended) return events;
      timeMs += dt * 1000;
      for (const p of players.values()) updatePlayer(p, dt, events);
      bullets = bullets.filter((b) => updateBullet(b, dt, events));
      flyItems(dt, events);
      for (const cloud of smokes) cloud.left -= dt;
      smokes = smokes.filter((cloud) => cloud.left > 1e-9);
      burstGrenades(dt, events);
      loot.expire(timeMs);
      if (timeMs >= durationSec * 1000 - 1e-6) {
        ended = true;
        events.push({ type: 'matchEnd' });
      }
      return events;
    },
    snapshot(): Snapshot {
      return {
        timeMs,
        remainingSec: ended ? 0 : Math.max(0, durationSec - timeMs / 1000),
        grenades: thrown.list(),
        thrown: items.list(),
        bags: loot.list(),
        smokes: smokes.map((cloud) => ({ ...cloud, pos: { ...cloud.pos } })),
        players: [...players.values()].map((p) => ({
          id: p.id, name: p.name, teamId: p.id, pos: p.body.pos, velY: p.body.velY, yaw: p.yaw, pitch: p.pitch,
          crouched: p.body.crouched, grounded: p.body.grounded ?? true, climb: p.body.climb ?? null, firingLeft: p.body.firingLeft ?? 0, health: p.health, alive: p.alive, ...inHand(p),
          reloading: p.reloadLeft > 0, grenades: { ...p.grenades }, throwWait: p.throwWait,
          items: [...p.items], itemWait: p.itemWait, gunsEmpty: p.mags.every((mag, slot) => mag === 0 && p.reserves[slot] === 0), kills: p.kills,
          deaths: p.deaths, lastSeq: p.lastSeq,
        })),
      };
    },
  };
}
