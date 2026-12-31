import { GRENADE_IDS } from '../content/grenades';
import { weapons } from '../content/weapons';
import { AIMED_RECOIL } from '../content/weapons/handling';
import { handKinds } from '../core/hand';
import { createRecoil } from '../core/recoil';
import type { InputCmd, PlayerSnapshot } from '../core/types';
import { createAim } from './aim';
import { grenadeAction, weaponAction } from './controls/actions';
import { actionFor } from './controls/bindings';
import type { PlayGate } from './device/playGate';
import { createItemSelect } from './itemSelect';
import { keys } from './controls/keys';
import { settings } from './settings';
import type { Steer } from './touch/stick';
import { createWeaponSelect } from './weaponSelect';

const SENSITIVITY = 0.0022;
/** radians of turn for each screen point a finger moves */
const TOUCH_SENSITIVITY = 0.005;
/** turning is slower through a sight */
const AIMED_TURN = 0.45;
const MAX_PITCH = 1.55;
const level = (pitch: number) => Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch));

export function createInput(canvas: HTMLCanvasElement, startSlot: number, gate: PlayGate) {
  const down = new Set<string>(); // the bound keys and mouse buttons held now
  const touched = new Map<string, Set<string>>(); // actions held on the screen, and by which buttons
  let stick: Steer | null = null;
  let yaw = 0;
  let pitch = 0;
  const recoil = createRecoil();
  let settledAt = performance.now();
  const aim = createAim();
  const hands = weapons.all().length; // the slot after the last gun: a grenade or a throwable
  const item = createItemSelect();
  const weapon = createWeaponSelect(hands + 1, startSlot, (slot) => slot !== hands || item.current() !== '');
  let gunsEmpty = false;
  let winding = false; // fire held with a grenade or item in hand: the landing mark shows, letting go throws
  let toss = ''; // the item thrown now
  let reload = false;
  let grenade = '';
  let tossing = ''; // a grenade key held down: the landing mark shows, letting go throws
  let use = false;
  let jump = false;
  let clicked = false;
  const held = (action: string) => touched.has(action) || (keys.all()[action]?.some((code) => down.has(code)) ?? false);
  const release = () => { down.clear(); touched.clear(); stick = null; tossing = ''; winding = false; aim.reset(); };
  const inHands = () => weapon.slot() === hands;
  const isGrenade = (id: string) => GRENADE_IDS.includes(id);
  /** sights are for guns */
  const sighting = () => !inHands() && aim.active();
  /** where the player sees, which is where a shot fired now would go: their aim, pushed by the recoil */
  const look = () => {
    const now = performance.now();
    recoil.step((now - settledAt) / 1000);
    settledAt = now;
    return { yaw: yaw + recoil.yaw, pitch: level(pitch + recoil.pitch), aiming: sighting() };
  };
  /** switching away puts the item back without throwing it */
  const settle = () => { if (!inHands()) winding = false; };

  /** what happens the moment a key goes down; held actions are read each tick instead */
  const onPress: Record<string, () => void> = {
    fire: () => {
      if (inHands()) winding = item.current() !== '';
      else clicked = true; // a click shorter than one tick must still fire
    },
    throwables: () => { if (inHands()) item.next(); else weapon.pick(hands); },
    reload: () => { reload = true; },
    loot: () => { use = true; },
    jump: () => { jump = true; },
    ...Object.fromEntries(weapons.all().map((w, slot) => [weaponAction(w.id), () => { weapon.pick(slot); settle(); }])),
    ...Object.fromEntries(GRENADE_IDS.map((id) => [grenadeAction(id), () => { tossing = id; }])),
  };
  /** Returns true when the game used the key, so the browser should not. */
  function press(code: string, repeat: boolean): boolean {
    const action = gate.playing() ? actionFor(keys.all(), code) : undefined;
    if (!action) return false;
    down.add(code);
    if (action === 'aim') aim.hold(code, true);
    if (!repeat) onPress[action]?.();
    return true;
  }
  /** letting go is what throws whatever was being aimed */
  function finishThrow(action: string): void {
    if (tossing && action === grenadeAction(tossing) && !held(action)) {
      grenade = tossing;
      tossing = '';
    }
    if (winding && action === 'fire' && !held('fire')) {
      if (isGrenade(item.current())) grenade = item.current();
      else toss = item.current();
      winding = false;
    }
  }
  function letGo(code: string): void {
    down.delete(code);
    aim.hold(code, false);
    const action = actionFor(keys.all(), code);
    if (action) finishThrow(action);
  }

  /** takes a screen button's hold off an action; true when it was the last */
  function lift(action: string, source: string): boolean {
    const sources = touched.get(action);
    if (!sources?.delete(source)) return false;
    if (action === 'aim') aim.hold(`touch ${source}`, false);
    if (sources.size === 0) touched.delete(action);
    return true;
  }

  function rotate(dx: number, dy: number, radiansPerPoint: number): void {
    const speed = radiansPerPoint * (sighting() ? AIMED_TURN : 1);
    const own = recoil.counter({ yaw: -dx * speed, pitch: -dy * speed });
    yaw += own.yaw;
    pitch = level(pitch + own.pitch);
  }

  canvas.addEventListener('click', () => { if (!gate.touch()) gate.enter(); });
  addEventListener('keydown', (e) => {
    if (press(e.code, e.repeat)) e.preventDefault(); // or Tab and Space would press menu buttons
  });
  addEventListener('keyup', (e) => {
    letGo(e.code);
    // macOS sends no key-up for keys let go while Command is down, so let go of everything
    if (e.key === 'Meta') release();
  });
  addEventListener('blur', release);
  const unsubscribe = gate.onChange((playing) => { if (!playing) release(); });
  addEventListener('contextmenu', (e) => e.preventDefault());
  // on a touch screen a tap also makes mouse events, which must not fire the gun
  addEventListener('mousedown', (e) => {
    if (!gate.touch() && press(`Mouse${e.button}`, false)) e.preventDefault(); // no middle button scrolling
  });
  addEventListener('mouseup', (e) => {
    if (gate.playing() && e.button > 2) e.preventDefault(); // side buttons would leave the page
    if (!gate.touch()) letGo(`Mouse${e.button}`);
  });
  addEventListener('wheel', (e) => {
    if (!gate.playing()) return;
    e.preventDefault(); // a sideways swipe must not go back a page
    weapon.scroll(e.deltaX, e.deltaY, e.timeStamp);
    settle();
  }, { passive: false });
  addEventListener('mousemove', (e) => {
    if (gate.playing() && !gate.touch()) rotate(e.movementX, e.movementY, SENSITIVITY * settings.sensitivity);
  });

  const axis = (plus: string, minus: string) => Number(held(plus)) - Number(held(minus));

  return {
    look,
    /** a screen button goes down; `source` tells two buttons for one action apart */
    start(action: string, source: string): void {
      if (!gate.playing()) return;
      const sources = touched.get(action) ?? new Set<string>();
      touched.set(action, sources.add(source));
      if (action === 'aim') aim.hold(`touch ${source}`, true);
      onPress[action]?.();
    },
    end(action: string, source: string): void {
      if (lift(action, source)) finishThrow(action);
    },
    /** the finger was taken away, not lifted: nothing is thrown */
    cancel(action: string, source: string): void {
      if (!lift(action, source)) return;
      if (tossing && action === grenadeAction(tossing)) tossing = '';
      if (action === 'fire') winding = false;
    },
    /** where the thumb stick points, or null when it is let go */
    stick(move: Steer | null): void {
      stick = move;
    },
    /** a finger dragged this far across the screen */
    turn(dx: number, dy: number): void {
      if (gate.playing()) rotate(dx, dy, TOUCH_SENSITIVITY * settings.touchSensitivity);
    },
    /** lets go of everything, as when the phone is turned */
    release,
    dispose: unsubscribe,
    /** the host says a shot of mine has gone off */
    kick(weaponId: string): void {
      look(); // bring the last kick up to date first
      recoil.kick(weapons.get(weaponId).recoil, sighting() ? AIMED_RECOIL : 1);
    },
    /** what the host says the player carries. Running out of rounds in every gun brings out the items. */
    carry(me: Pick<PlayerSnapshot, 'grenades' | 'items' | 'gunsEmpty'>): void {
      const chosen = item.current();
      item.carry(handKinds(GRENADE_IDS, me.grenades, me.items));
      if (item.current() !== chosen) winding = false; // never throw what the player was not aiming
      if (inHands() && !item.current()) weapon.back(); // the last one is gone: the gun comes out again
      const out = me.gunsEmpty && me.items.length > 0;
      if (out && !gunsEmpty) weapon.pick(hands);
      gunsEmpty = out;
    },
    /** the grenade or item the hand holds, or would hold */
    chosen: (): string => item.current(),
    /** the throwable being aimed from the hand, or '' */
    winding: () => (winding && !isGrenade(item.current()) ? item.current() : ''),
    face(angle: number): void {
      yaw = angle;
      pitch = 0;
      recoil.reset();
      weapon.reset(); // a fresh spawn starts with the chosen weapon
      tossing = ''; // a key held through death must not throw the new life's grenade
      winding = false;
      toss = '';
      gunsEmpty = false;
      for (const [action, sources] of [...touched]) for (const source of [...sources]) lift(action, source); // aim and crouch do not stay on into a new life
    },
    held,
    /** the grenade being aimed, by its own key or from the hand, or '' */
    tossing: () => tossing || (winding && isGrenade(item.current()) ? item.current() : ''),
    command(seq: number, viewTimeMs: number): InputCmd {
      const fire = !inHands() && (held('fire') || clicked); // winding up a throw is not firing
      clicked = false;
      const view = look();
      const cmd = {
        seq,
        viewTimeMs,
        yaw: view.yaw,
        pitch: view.pitch,
        moveX: stick ? stick.moveX : axis('right', 'left'),
        moveZ: stick ? stick.moveZ : axis('forward', 'back'),
        sprint: stick ? stick.sprint : !held('walk'), // running is the normal pace
        crouch: held('crouch'),
        prone: held('prone'),
        fire,
        aim: sighting(),
        reload,
        slot: weapon.slot(),
        item: toss || item.current(),
        toss: toss !== '',
        grenade,
        use,
        jump,
      };
      reload = false;
      grenade = '';
      toss = '';
      use = false;
      jump = false;
      return cmd;
    },
  };
}
