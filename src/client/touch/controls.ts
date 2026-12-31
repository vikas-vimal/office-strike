/**
 * Fingers on the glass, turned into the same actions the keys make. Each finger keeps to what it first
 * touched: the stick, a button, or the open screen to look around.
 */
import { weaponAction } from '../controls/actions';
import type { PlayGate } from '../device/playGate';
import type { PlayerSnapshot } from '../../core/types';
import { PAUSE, TOUCH_BUTTONS, type TouchButton } from './buttons';
import { STICK } from './layer';
import { steer, type Steer } from './stick';

/** what the controls need of the input */
export interface TouchInput {
  start(action: string, source: string): void;
  end(action: string, source: string): void;
  cancel(action: string, source: string): void;
  stick(move: Steer | null): void;
  turn(dx: number, dy: number): void;
  held(action: string): boolean;
  tossing(): string;
  winding(): string;
}

interface Grip {
  move(e: PointerEvent): void;
  up(e: PointerEvent): void;
  cancel(): void;
}

export interface TouchOptions {
  layer: HTMLElement;
  hud: HTMLElement;
  input: TouchInput;
  gate: PlayGate;
  /** aim only while the button is held, instead of on and off with a tap */
  aimHold: () => boolean;
}

const TOGGLE = 'toggle';

export function bindTouchControls({ layer, hud, input, gate, aimHold }: TouchOptions) {
  const stick = layer.querySelector<HTMLElement>(`#${STICK}`)!;
  const knob = stick.querySelector('i')!;
  const cancelZone = layer.querySelector<HTMLElement>('#touchCancel')!;
  const buttons = new Map(TOUCH_BUTTONS.map((b) => [b.id, layer.querySelector<HTMLElement>(`[data-touch="${b.id}"]`)!]));
  const grips = new Map<number, Grip>();
  /** grips that are walking: only one finger steers */
  const walkers = new WeakSet<Grip>();
  const off = new AbortController();

  const overCancel = (e: PointerEvent) => {
    if (cancelZone.hidden) return false;
    const box = cancelZone.getBoundingClientRect();
    return e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
  };

  /** drags turn the view, whether they began on the open screen or on a button */
  function looker(from: PointerEvent) {
    let [x, y] = [from.clientX, from.clientY];
    return (e: PointerEvent) => {
      input.turn(e.clientX - x, e.clientY - y);
      [x, y] = [e.clientX, e.clientY];
    };
  }

  function lookGrip(e: PointerEvent): Grip {
    return { move: looker(e), up: () => {}, cancel: () => {} };
  }

  /** the stick's middle goes where the thumb lands, and home again when it lifts */
  function stickGrip(e: PointerEvent): Grip {
    const home = stick.getBoundingClientRect();
    const radius = home.width / 2; // as drawn, whatever size the player chose
    const drawn = home.width / stick.offsetWidth || 1;
    const [x, y] = [e.clientX, e.clientY];
    // transform, not translate: the layout uses translate to hold a part the player has moved
    stick.style.transform = `translate(${x - (home.left + home.width / 2)}px, ${y - (home.top + home.height / 2)}px)`;
    stick.classList.add('on');
    const rest = () => {
      stick.style.transform = '';
      stick.classList.remove('on', 'run');
      knob.style.translate = '';
      input.stick(null);
    };
    return {
      move(to) {
        const [dx, dy] = [to.clientX - x, to.clientY - y];
        const move = steer(dx, dy, radius);
        const pull = Math.min(1, radius / Math.max(1, Math.hypot(dx, dy)));
        knob.style.translate = `${(dx * pull) / drawn}px ${(dy * pull) / drawn}px`; // the knob grows with the stick
        stick.classList.toggle('run', move.sprint);
        input.stick(move);
      },
      up: rest,
      cancel: rest,
    };
  }

  function buttonGrip(button: TouchButton, el: HTMLElement, e: PointerEvent): Grip {
    const { action, id } = button;
    const look = looker(e);
    const idle: Grip = { move: look, up: () => {}, cancel: () => {} };
    el.classList.add('pressed');
    const done = () => el.classList.remove('pressed');

    if (action === PAUSE) return { move: () => {}, up: () => { done(); gate.leave(); }, cancel: done };
    if (button.kind === 'tap') {
      // standing up comes first: a crouched or lying player cannot jump
      const down = action === 'jump' ? ['crouch', 'prone'].filter((a) => input.held(a)) : [];
      if (down.length) down.forEach((a) => input.end(a, TOGGLE));
      else {
        input.start(action, id);
        input.end(action, id);
      }
      return { ...idle, up: done, cancel: done };
    }
    if (button.kind === 'toggle' && !(action === 'aim' && aimHold())) {
      if (input.held(action)) input.end(action, TOGGLE);
      else {
        // one stance at a time
        if (action === 'crouch') input.end('prone', TOGGLE);
        if (action === 'prone') input.end('crouch', TOGGLE);
        input.start(action, TOGGLE);
      }
      return { ...idle, up: done, cancel: done };
    }
    input.start(action, id);
    const drop = () => { done(); input.cancel(action, id); };
    return {
      move(to) {
        look(to);
        cancelZone.classList.toggle('over', overCancel(to));
      },
      up(to) {
        if (overCancel(to)) return drop();
        done();
        input.end(action, id);
      },
      cancel: drop,
    };
  }

  /** the half of the screen where the stick rests is for walking, so a left hander can swap sides */
  function onStickSide(e: PointerEvent): boolean {
    const home = stick.getBoundingClientRect();
    const left = home.left + home.width / 2 < innerWidth / 2;
    return left ? e.clientX < innerWidth * 0.45 : e.clientX > innerWidth * 0.55;
  }

  function gripFor(e: PointerEvent): Grip {
    const el = (e.target as Element).closest<HTMLElement>('[data-touch]');
    const button = el && TOUCH_BUTTONS.find((b) => b.id === el.dataset.touch);
    if (el && button) return buttonGrip(button, el, e);
    const walking = [...grips.values()].some((g) => walkers.has(g));
    if (!walking && (onStickSide(e) || (e.target as Element).closest(`#${STICK}`))) {
      const grip = stickGrip(e);
      walkers.add(grip);
      return grip;
    }
    return lookGrip(e);
  }

  /** parts of the HUD that can be tapped: a gun's slot, the score, the loot prompt, the grenade badge */
  function tapHud(e: PointerEvent): boolean {
    const target = e.target as Element;
    const gun = target.closest<HTMLElement>('.slot[data-gun]')?.dataset.gun;
    const action = gun ? weaponAction(gun)
      : target.closest('#handBadge') ? 'throwables'
      : target.closest('#loot') ? 'loot'
      : target.closest('#tally, #board') ? 'scoreboard' : '';
    if (!action) return false;
    if (action === 'scoreboard' && input.held(action)) input.end(action, TOGGLE);
    else if (action === 'scoreboard') input.start(action, TOGGLE);
    else {
      if (gun) input.end('aim', TOGGLE); // the new gun comes up from the hip
      input.start(action, 'hud');
      input.end(action, 'hud');
    }
    return true;
  }

  const take = (id: number): Grip | undefined => {
    const grip = grips.get(id);
    grips.delete(id);
    return grip;
  };
  const listen = <K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void) =>
    el.addEventListener(type, fn, { signal: off.signal });

  listen(layer, 'pointerdown', (e) => {
    if (!gate.playing()) return;
    e.preventDefault(); // or the browser makes up mouse events after the tap
    (e.target as Element).setPointerCapture?.(e.pointerId);
    grips.set(e.pointerId, gripFor(e));
  });
  listen(layer, 'pointermove', (e) => grips.get(e.pointerId)?.move(e));
  listen(layer, 'pointerup', (e) => take(e.pointerId)?.up(e));
  // the browser took the finger away (a system swipe, a call): nothing held is thrown
  listen(layer, 'pointercancel', (e) => take(e.pointerId)?.cancel());
  listen(layer, 'lostpointercapture', (e) => take(e.pointerId)?.cancel());
  listen(hud, 'pointerdown', (e) => {
    if (gate.playing() && tapHud(e)) e.preventDefault();
  });

  function drop(): void {
    for (const id of [...grips.keys()]) take(id)?.cancel();
  }
  const unsubscribe = gate.onChange((playing) => {
    if (!playing) drop();
    layer.hidden = !playing || !gate.touch();
  });
  layer.hidden = !gate.playing() || !gate.touch();

  return {
    /** call once a frame with my own state */
    frame(me: PlayerSnapshot): void {
      for (const b of TOUCH_BUTTONS) {
        const el = buttons.get(b.id)!;
        if (b.kind === 'toggle' || b.kind === 'hold') el.classList.toggle('on', input.held(b.action));
        if (!b.grenade) continue;
        const count = me.grenades[b.grenade] ?? 0;
        el.querySelector('b')!.textContent = String(count);
        el.classList.toggle('out', count === 0);
        el.classList.toggle('waiting', count > 0 && me.throwWait > 0);
        el.classList.toggle('on', input.tossing() === b.grenade);
      }
      cancelZone.hidden = !input.tossing() && !input.winding();
      if (cancelZone.hidden) cancelZone.classList.remove('over');
    },
    drop,
    dispose(): void {
      drop();
      unsubscribe();
      off.abort();
      layer.hidden = true;
    },
  };
}
export type TouchControls = ReturnType<typeof bindTouchControls>;
