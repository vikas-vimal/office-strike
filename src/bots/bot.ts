/**
 * One bot. It thinks a few times a second (what it can see, what to do) and every tick turns that into the
 * same input a person's keyboard and mouse would send, so the match treats it like any other player.
 */
import type { Near } from '../core/boxIndex';
import { AIMED_RECOIL } from '../content/weapons/handling';
import { EYE, HEAD_RADIUS, HEIGHT, PRONE } from '../core/constants';
import { bodyPoints, predictPath, type Grenades } from '../core/grenades';
import { createRecoil } from '../core/recoil';
import { predictThrow, type Throwables } from '../core/throwables';
import type { InputCmd, MatchEvent, PlayerId, PlayerSnapshot, Snapshot, Vec3, WeaponDef } from '../core/types';
import { anglesTo, createAim, type Angles } from './aim';
import { BEHAVIOURS } from './behaviours';
import type { Lob, Plan, Situation } from './behaviours/types';
import { aimLob } from './lob';
import { createWalker, type Planner } from './nav/walker';
import { createMemory, distance, look, wrap, type Contact } from './senses';
import type { Sight } from './sight';
import type { Skill } from './skill';

/** what every bot in a match shares */
export interface Kit {
  weapons: WeaponDef[];
  grenades: Grenades;
  throwables: Throwables;
  clear: Sight;
  near: Near;
  planner: Planner;
  places: Situation['places'];
  noticeable: (id: PlayerId) => boolean;
}

const LOB_SEC = 1.2;
const LOB_STEP = 1 / 30;
/** how close the view must be to the angle of a climb or a throw */
const LINED_UP = 0.06;
const SPRINT_FROM_M = 4;
const JUMP_GAP_SEC = 0.5;
const HEARD_ERROR_M = 4;
/** an enemy farther than this is worth looking through the sights for, which steadies the gun */
const SIGHTS_FROM_M = 12;

export function createBot({ id, skill, primary, kit, random }: { id: PlayerId; skill: Skill; primary: string; kit: Kit; random: () => number }) {
  const { weapons } = kit;
  const home = Math.max(0, weapons.findIndex((w) => w.id === primary));
  const marksman = weapons[home]?.sight.kind === 'scope';
  const memory = createMemory();
  const aim = createAim(skill, random);
  const recoil = createRecoil(random);
  let sighted = false;
  const walker = createWalker(kit.planner);
  const behaviours = BEHAVIOURS.map((make) => make());
  const empty = new Set<number>();
  let plan: Plan = {};
  let lob: (Lob & { angles: Angles; until: number }) | null = null;
  let target = '';
  let headshot = false;
  let slot = home;
  let seq = 0;
  let fired = false;
  let burstLeft = 0;
  let pauseUntil = 0;
  let jumpAt = 0;
  let fresh = true;

  const between = ([low, high]: [number, number]) => low + random() * (high - low);
  const eyeOf = (me: PlayerSnapshot): Vec3 => ({ x: me.pos.x, y: me.pos.y + (me.crouched ? EYE.crouch : EYE.stand), z: me.pos.z });

  function reset(): void {
    plan = {};
    lob = null;
    target = '';
    slot = home;
    fresh = true;
    empty.clear();
    walker.stop();
    recoil.reset();
    sighted = false;
    memory.contacts.clear();
    memory.noise = memory.threat = memory.danger = null;
    memory.blindUntil = 0;
  }

  function noteAmmo(me: PlayerSnapshot): void {
    const held = weapons.findIndex((w) => w.id === me.weapon);
    if (held < 0) return;
    if (me.gunsEmpty) weapons.forEach((_, i) => empty.add(i));
    else if (me.ammo === 0 && me.reserve === 0) empty.add(held);
    else empty.delete(held);
  }

  function readyLob(wanted: Lob, me: PlayerSnapshot, now: number): void {
    const eye = eyeOf(me);
    const angles = wanted.kind === 'grenade'
      ? aimLob((dir) => predictPath(kit.grenades.get(wanted.id), eye, dir, kit.near, LOB_STEP), eye, wanted.at, 6, false)
      : aimLob((dir) => predictThrow(kit.throwables.get(wanted.id), eye, dir, kit.near, LOB_STEP), eye, wanted.at, 0.9, true);
    if (angles) lob = { ...wanted, angles, until: now + LOB_SEC };
  }

  /** where on the enemy to aim, allowing for the moment since it was last looked at */
  function aimPoint(c: Contact, now: number): Vec3 {
    const late = now - c.seenAt;
    const height = c.crouched ? HEIGHT.crouch : HEIGHT.stand;
    const lying = c.lyingYaw !== undefined;
    const head = c.headOnly || headshot;
    // a lying body is behind its head, not under it
    const at = lying && !head
      ? bodyPoints(c.pos, c.crouched, c.lyingYaw).chest
      : { ...c.pos, y: c.pos.y + (lying ? PRONE.headY : head ? height - HEAD_RADIUS : height * 0.6) };
    return { x: at.x + c.vel.x * late, y: at.y, z: at.z + c.vel.z * late };
  }

  /** bursts from an automatic gun, one squeeze at a time from the others */
  function trigger(gun: WeaponDef, now: number, dt: number): boolean {
    if (now < pauseUntil) return false;
    if (!gun.automatic) {
      if (fired) return false; // let go first
      pauseUntil = now + gun.fireIntervalSec + between(skill.pauseSec);
      return true;
    }
    if (burstLeft <= 0) burstLeft = Math.round(between(skill.burst)) * gun.fireIntervalSec;
    burstLeft -= dt;
    if (burstLeft <= 0) pauseUntil = now + between(skill.pauseSec);
    return true;
  }

  return {
    id,

    think(snap: Snapshot, me: PlayerSnapshot, now: number): void {
      if (!me.alive) return;
      look(memory, me, snap, now, { skill, clear: kit.clear, noticeable: kit.noticeable });
      noteAmmo(me);
      const situation: Situation = {
        me, snap, now, skill, memory, random, weapons, marksman, empty, places: kit.places,
        idle: walker.idle(),
        straight: (to) => kit.planner.grid.straight(me.pos, to),
      };
      let best = behaviours[0]!;
      let most = 0;
      for (const b of behaviours) {
        const urge = b.urge(situation);
        if (urge > most) [best, most] = [b, urge];
      }
      plan = best.act(situation);
      if (plan.target && plan.target !== target) {
        aim.acquire();
        headshot = random() < skill.headShare;
      }
      target = plan.target ?? '';
      if (plan.goTo) walker.goTo(plan.goTo);
      else walker.stop();
      if (plan.slot !== undefined) slot = plan.slot;
      if (plan.lob && !lob) readyLob(plan.lob, me, now);
    },

    /** the input for this tick, or null while dead */
    command(me: PlayerSnapshot, now: number, dt: number): InputCmd | null {
      if (!me.alive) return null;
      if (fresh) {
        aim.face({ yaw: Math.atan2(me.pos.x, me.pos.z), pitch: 0 }); // spawn looking inwards
        fresh = false;
      }
      aim.settle(dt);
      const eye = eyeOf(me);
      const stride = walker.step(me, dt);
      const gun = weapons.find((w) => w.id === me.weapon);
      if (lob && now > lob.until) lob = null;

      const contact = target ? memory.contacts.get(target) : undefined;
      let shoot = false;
      let want: Angles = { yaw: aim.yaw, pitch: 0 };
      if (lob) want = lob.angles;
      else if (contact?.visible) {
        const at = aimPoint(contact, now);
        want = gun ? aim.solve(eye, at, contact.vel, gun) : anglesTo(eye, at);
        shoot = now - contact.since >= skill.reactionSec && aim.on(want, distance(eye, at));
      } else if (plan.look) want = anglesTo(eye, plan.look);
      else if (stride.x || stride.z) want = { yaw: Math.atan2(-stride.x, -stride.z), pitch: 0 };
      if (stride.climbYaw !== null) want = { yaw: stride.climbYaw, pitch: 0 };
      aim.turn(want, dt);
      recoil.step(dt);

      // where the bot really looks: its own aim, pushed by the recoil it has not pulled back against
      let yaw = wrap(aim.yaw + recoil.yaw);
      let jump = false;
      if (now >= jumpAt && me.grounded) {
        if (stride.climbYaw !== null && Math.abs(wrap(stride.climbYaw - yaw)) < LINED_UP) {
          yaw = stride.climbYaw;
          jump = true;
        } else if (stride.hop) jump = true;
        if (jump) jumpAt = now + JUMP_GAP_SEC;
      }

      // the direction to move in, as forward and sideways of where the bot looks
      const way = stride.x || stride.z ? stride : (plan.step ?? { x: 0, z: 0 });
      const sin = Math.sin(yaw);
      const cos = Math.cos(yaw);
      const moveX = way.x * cos - way.z * sin;
      const moveZ = -way.x * sin - way.z * cos;

      const fire = !lob && shoot && !!gun && me.ammo > 0 && !me.reloading && trigger(gun, now, dt);
      fired = fire;
      let grenade = '';
      let toss = false;
      const item = lob?.kind === 'item' ? lob.id : '';
      const hands = lob?.kind === 'item';
      if (lob && Math.abs(wrap(lob.angles.yaw - yaw)) < LINED_UP && Math.abs(lob.angles.pitch - aim.pitch) < LINED_UP) {
        if (lob.kind === 'grenade') grenade = lob.id;
        else toss = true;
        lob = null;
      }
      sighted = !!contact?.visible && !!gun && (!gun.automatic || distance(eye, contact.pos) > SIGHTS_FROM_M);
      return {
        seq: ++seq,
        moveX, moveZ, yaw, pitch: aim.pitch + recoil.pitch,
        sprint: !target && stride.far > SPRINT_FROM_M && moveZ > 0.85,
        crouch: !!plan.crouch,
        prone: false,
        fire,
        aim: sighted,
        reload: !!plan.reload && !!gun && me.ammo < gun.magSize,
        slot: hands ? weapons.length : slot,
        item, toss, grenade,
        use: !!plan.use,
        jump,
        viewTimeMs: 0, // filled in by the crew: bots aim at where people are now
      };
    },

    hear(event: MatchEvent, me: PlayerSnapshot, snap: Snapshot, now: number): void {
      if (event.type === 'shot' && event.by === id) {
        const fired = weapons.find((w) => w.id === event.weapon);
        if (fired) recoil.kick(fired.recoil, (sighted ? AIMED_RECOIL : 1) * (1 - skill.recoilControl));
      }
      if ((event.type === 'shot' && event.by !== id) || event.type === 'explode') {
        const away = distance(me.pos, event.pos);
        // the latest nearby noise wins over an older, farther one
        const stale = !memory.noise || now - memory.noise.at > 2 || away < distance(me.pos, memory.noise.pos);
        if (away < skill.hearDistance && stale) {
          const off = () => (random() * 2 - 1) * HEARD_ERROR_M * (away / skill.hearDistance);
          memory.noise = { pos: { x: event.pos.x + off(), y: me.pos.y, z: event.pos.z + off() }, at: now };
        }
      } else if (event.type === 'hit' && event.on === id && event.by !== id) {
        const from = snap.players.find((p) => p.id === event.by);
        if (from) memory.threat = { id: from.id, pos: { ...from.pos }, at: now };
      } else if (event.type === 'flash' && event.id === id) {
        memory.blindUntil = Math.max(memory.blindUntil, now + event.seconds * 0.85);
        for (const c of memory.contacts.values()) c.visible = false;
        lob = null;
      } else if (event.type === 'kill') {
        if (event.victim === id) reset();
        memory.contacts.delete(event.victim);
        if (memory.threat?.id === event.victim) memory.threat = null;
      } else if (event.type === 'loot' && event.by === id) empty.clear();
    },
  };
}
export type Bot = ReturnType<typeof createBot>;
