import { grenades } from '../content/grenades';
import { maps } from '../content/maps';
import { throwables } from '../content/throwables';
import { weapons } from '../content/weapons';
import { TICK_HZ } from '../core/constants';
import { aimDir } from '../core/aim';
import { createBoxIndex } from '../core/boxIndex';
import { bodyPoints, predictAim } from '../core/grenades';
import { createLoop } from '../core/loop';
import { aimThrow } from '../core/throwables';
import { reloadFor } from '../content/reloads';
import { inReach } from '../core/loot';
import { createMover } from '../core/movement';
import type { Body, InputCmd, MatchEvent, Snapshot } from '../core/types';
import { JoinError, type Link } from '../net/clientPeer';
import { MAX_CMDS_PER_MSG } from '../protocol/messages';
import { createAimTarget } from './aimTarget';
import { createAudio } from './audio';
import { hint } from './controls/keys';
import type { PlayGate } from './device/playGate';
import { createFrameGate } from './frameGate';
import { createHud } from './hud';
import { createInput } from './input';
import { interpolate } from './interpolation';
import { bodyNow } from './motion';
import { createViewClock } from './viewClock';
import { reconcile } from './prediction';
import { createRenderer } from './render';
import { createReveals } from './reveals';
import { createGait } from './sound/gait';
import type { Assets } from './scene/assets';
import { loadLook } from './scene/look';
import { createReloadClock } from './scene/reload/clock';
import { cuesBetween } from './scene/reload/timeline';
import { themeOf } from './scene/world';
import { RESTING_FPS, settings } from './settings';
import { bindTouchControls } from './touch/controls';
import { ammoSign } from './ui/ammoSign';
import { createNameTag } from './ui/nameTag';

// below the 100 ms rewind limit, so there is room left for network and input delay
const VIEW_DELAY_MS = 60;
const HOST_SILENT_MS = 5000;
const SNAPSHOTS_KEPT = 30;
const REDUNDANT_CMDS = Math.min(3, MAX_CMDS_PER_MSG);

export interface GameOptions {
  link: Link;
  name: string;
  primary: string;
  assets: Assets;
  canvas: HTMLCanvasElement;
  gate: PlayGate;
  /** the host has gone quiet or closed the room */
  onLost: () => void;
  onOver: () => void;
}

export async function startGame({ link, name, primary, assets, canvas, gate, onLost, onOver }: GameOptions) {
  // the host says which map it is running, so wait for that before building anything
  const welcome = await new Promise<{ id: string; mapId: string }>((resolve, reject) => {
    link.onMessage((msg) => {
      if (msg.t === 'welcome') resolve(msg);
      else if (msg.t === 'full') reject(new JoinError('full'));
    });
    link.onClose(() => reject(new JoinError('closed')));
    link.send({ t: 'hello', name, primary });
  });
  const map = maps.get(welcome.mapId);
  const near = createBoxIndex(map.boxes); // for finding where an aimed throw ends up
  // already downloaded by the menu; if anything here fails, leave the room rather than stand there
  const { mover, renderer } = await (async () => {
    const mover = await createMover(map);
    const look = await loadLook(themeOf(map).sky);
    return { mover, renderer: createRenderer(canvas, map, assets, look, settings.quality) };
  })().catch((error: unknown) => {
    link.close();
    throw error;
  });
  const input = createInput(canvas, weapons.all().findIndex((w) => w.id === primary), gate);
  const audio = createAudio(map.surface);
  const hud = createHud(map, assets, () => (gate.touch() ? 'Tap to loot' : `Press ${hint('loot')} to loot`));
  const touch = bindTouchControls({
    layer: document.getElementById('touch')!, hud: document.getElementById('hud')!, input, gate, aimHold: () => settings.aimHold,
  });
  const reveals = createReveals();
  const aimedAt = createAimTarget(near);
  const nameTag = createNameTag(document.getElementById('hud')!);

  const myId = welcome.id;
  let seq = 0;
  let body: Body | null = null;
  let pending: InputCmd[] = [];
  let snaps: Snapshot[] = [];
  const hostClock = createViewClock(VIEW_DELAY_MS);
  let heardAt = performance.now();
  let over = false;
  let stopped = false;
  const myGait = createGait();
  let speed = 0;
  const strides = new Map<string, { x: number; z: number; gait: ReturnType<typeof createGait> }>();
  const reload = createReloadClock();
  let reloadHeard = -1; // how far into my reload the sounds have been played
  const isGun = (id: string) => weapons.all().some((w) => w.id === id);

  const viewTime = () => hostClock.at(performance.now());
  const mine = () => snaps.at(-1)?.players.find((p) => p.id === myId);
  const ear = () => ({ x: body?.pos.x ?? 0, z: body?.pos.z ?? 0, yaw: input.look().yaw });

  function onEvents(events: MatchEvent[]): void {
    renderer.events(events);
    hud.events(events);
    reveals.events(events, performance.now());
    for (const e of events) {
      if (e.type === 'shot') audio.shot(e.weapon, e.pos, ear(), e.by);
      if (e.type === 'shot' && e.by === myId) input.kick(e.weapon);
      if (e.type === 'throw') audio.toss(e.kind, e.pos, ear());
      if (e.type === 'bounce') audio.bounce(e.pos, ear());
      if (e.type === 'explode') audio.explode(e.kind, e.pos, ear());
      if (e.type === 'thump') audio.thump(throwables.get(e.kind).sound, e.pos, ear());
      if (e.type === 'pickup' && e.by === myId) audio.pickup();
      if (e.type === 'loot' && e.by === myId) audio.loot();
      if (e.type === 'flash' && e.id === myId) {
        audio.ringing(e.seconds);
        hud.blind(e.seconds, e.strength);
      }
      if (e.type === 'impact' && e.surface === 'world') audio.impact(e.pos, ear());
      if (e.type === 'hit' && e.by === myId) audio.hitMarker(false);
      if (e.type === 'kill' && e.killer === myId) audio.hitMarker(true);
      if (e.type === 'hit' && e.on === myId) {
        audio.hurt();
        hud.hurt(snaps.at(-1)?.players.find((p) => p.id === e.by)?.pos ?? null, ear());
      }
    }
  }

  link.onMessage((msg) => {
    if (msg.t === 'events') onEvents(msg.events);
    else if (msg.t === 'snap') {
      if (performance.now() - heardAt > HOST_SILENT_MS) hud.notice('');
      heardAt = performance.now();
      if (!over && msg.snap.remainingSec === 0) {
        over = true;
        gate.leave(); // the results need the mouse, and no screen buttons over them
        onOver();
      } else over = msg.snap.remainingSec === 0;
      if (msg.snap.timeMs <= (snaps.at(-1)?.timeMs ?? -1)) return; // late packet
      const before = mine();
      snaps = [...snaps, msg.snap].slice(-SNAPSHOTS_KEPT);
      const receivedAt = performance.now();
      hostClock.note(msg.snap.timeMs, receivedAt);
      const me = mine();
      if (!me) return;
      if (me.alive && !before?.alive) input.face(me.yaw || Math.atan2(me.pos.x, me.pos.z)); // spawn looking inwards
      // a dead player's gun may still read as reloading
      const busy = me.alive && me.reloading;
      reload.note(me.weapon, busy, busy ? weapons.get(me.weapon).reloadSec : 0, receivedAt);
      input.carry(me);
      pending = pending.filter((c) => c.seq > me.lastSeq);
      const server = { pos: me.pos, velY: me.velY, crouched: me.crouched, grounded: me.grounded, climb: me.climb, firingLeft: me.firingLeft };
      body = me.alive ? reconcile(server, me.lastSeq, pending, mover, 1 / TICK_HZ) : server;
      hud.update(msg.snap, me, input.held('scoreboard'), input.chosen());
    }
  });
  link.onClose(() => {
    gate.leave();
    hud.notice('The host closed this room.');
    if (!stopped) onLost();
  });

  const loop = createLoop(TICK_HZ, (dt) => {
    const me = mine();
    if (!body || !me || over) return;
    const pressed = input.command(++seq, viewTime());
    const cmd = { ...pressed, aim: pressed.aim && !me.reloading }; // no sights, no slow down
    pending = [...pending, cmd].slice(-TICK_HZ);
    if (me.alive) {
      const from = body.pos;
      body = mover.step(body, cmd, dt);
      const moved = Math.hypot(body.pos.x - from.x, body.pos.z - from.z);
      speed = moved / dt;
      const pace = !body.crouched && body.grounded ? myGait(moved, dt) : null; // crouched or airborne feet are silent
      if (pace) audio.step(body.pos, ear(), pace, true);
    } else speed = 0;
    link.send({ t: 'input', cmds: pending.slice(-REDUNDANT_CMDS) });
  });
  let last = performance.now();
  /** my body as it is this moment: the screen is drawn more often, and more evenly, than the game steps */
  const shownBody = (stood: Body, alive: boolean): Body =>
    bodyNow(mover, stood, alive && !over ? pending.at(-1) : undefined, loop.pending() + (performance.now() - last) / 1000);
  const ticker = setInterval(() => {
    const now = performance.now();
    loop.advance((now - last) / 1000);
    if (now - heardAt > HOST_SILENT_MS) {
      hud.notice('Lost connection to the host.');
      if (!over) onLost();
    }
    last = now;
  }, 1000 / 120);

  let drawn = performance.now();
  const due = createFrameGate();
  const frame = (now: number) => {
    if (stopped) return;
    // without the mouse the player is in a menu or reading the results
    if (!due(now, gate.playing() ? settings.frameLimit : RESTING_FPS)) return void requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0.001, (now - drawn) / 1000));
    drawn = now;
    const look = input.look();
    const me = mine();
    if (body && me) {
      const players = interpolate(snaps, viewTime());
      for (const p of players) {
        if (p.id === myId || !p.alive || p.crouched) continue;
        const s = strides.get(p.id) ?? { x: p.pos.x, z: p.pos.z, gait: createGait() };
        const pace = s.gait(Math.min(1, Math.hypot(p.pos.x - s.x, p.pos.z - s.z)), dt);
        if (pace) audio.step(p.pos, ear(), pace, false);
        strides.set(p.id, { x: p.pos.x, z: p.pos.z, gait: s.gait });
      }
      const shown = shownBody(body, me.alive);
      const aiming = look.aiming && me.alive && !me.reloading && !body.climb;
      const kind = me.alive && !body.climb ? input.tossing() : '';
      const eye = bodyPoints(shown.pos, shown.crouched).eye;
      const toss = kind && me.grenades[kind] && !me.throwWait ? predictAim(grenades.get(kind), eye, aimDir(look), near) : null;
      const wound = me.alive && !body.climb ? input.winding() : '';
      // a thrown item stops at what it hits, so its flight ends where it ends up
      const flick = wound && me.items.includes(wound) && !me.itemWait ? aimThrow(throwables.get(wound), eye, aimDir(look), near) : null;
      const reloadDone = me.alive ? reload.progress(performance.now()) : null;
      if (reloadDone !== null) for (const sound of cuesBetween(reloadFor(me.weapon).sounds, reloadHeard, reloadDone)) audio.foley(sound);
      reloadHeard = reloadDone ?? -1;
      const view = { toss: toss ?? flick, me: shown, yaw: look.yaw, pitch: look.pitch, weapon: me.weapon, aiming, speed, reload: reloadDone, alive: me.alive, climb: me.alive ? (shown.climb?.t ?? null) : null };
      renderer.props(snaps.at(-1)!);
      const loot = me.alive && snaps.at(-1)!.bags.some((b) => inReach(body!.pos, b.pos));
      const sight = renderer.draw(view, players, myId, dt);
      // no name while dead or once the match is over
      nameTag(me.alive && !over ? aimedAt(eye, aimDir(look), players, myId, performance.now()) : null, renderer.camera);
      const sign = me.alive ? ammoSign({ gun: isGun(me.weapon), reloading: me.reloading, ammo: me.ammo, reserve: me.reserve }) : null;
      touch.frame(me);
      hud.frame(shown.pos.x, shown.pos.z, look.yaw, { aiming, speed, loot, sight, sign, reloadDone, shooters: reveals.shooters(players, myId, performance.now()), pickups: (snaps.at(-1)!.pickups ?? []).map((b) => b.pos) });
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
    Object.assign(window, { __state: () => ({ myId, snap: snaps.at(-1) }), __face: input.face });
  }

  return {
    /** lets go of every key and finger, as when the phone is turned */
    release(): void {
      touch.drop();
      input.release();
    },
    stop(): void {
      stopped = true;
      touch.dispose();
      input.dispose();
      clearInterval(ticker);
      link.close();
      renderer.dispose();
    },
  };
}
export type Game = Awaited<ReturnType<typeof startGame>>;
