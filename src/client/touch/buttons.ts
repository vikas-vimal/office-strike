/** Every on-screen button. A new action is one entry here, plus where it sits in `styles/touch.css`. */
import { grenades } from '../../content/grenades';
import { grenadeAction } from '../controls/actions';
import { ICONS } from './icons';

/**
 * `hold` acts while the finger is down, `tap` once, `toggle` stays until tapped again, and `grenade` is
 * held to aim and lifted to throw.
 */
export type ButtonKind = 'hold' | 'tap' | 'toggle' | 'grenade';

export interface TouchButton {
  id: string;
  label: string;
  icon: string;
  /** an action id from the controls list, or `pause` */
  action: string;
  kind: ButtonKind;
  /** the grenade this throws */
  grenade?: string;
}

export const PAUSE = 'pause';
const icon = (id: string) => (ICONS as Record<string, string>)[id] ?? ICONS.grenade;

export const TOUCH_BUTTONS: TouchButton[] = [
  { id: 'fire', label: 'Fire', icon: ICONS.fire, action: 'fire', kind: 'hold' },
  { id: 'fireLeft', label: 'Second fire button', icon: ICONS.fire, action: 'fire', kind: 'hold' },
  { id: 'aim', label: 'Aim', icon: ICONS.aim, action: 'aim', kind: 'toggle' },
  { id: 'jump', label: 'Jump or climb', icon: ICONS.jump, action: 'jump', kind: 'tap' },
  { id: 'crouch', label: 'Crouch', icon: ICONS.crouch, action: 'crouch', kind: 'toggle' },
  { id: 'prone', label: 'Lie down', icon: ICONS.prone, action: 'prone', kind: 'toggle' },
  { id: 'reload', label: 'Reload', icon: ICONS.reload, action: 'reload', kind: 'tap' },
  ...grenades.all().map((g): TouchButton => ({ id: `grenade-${g.id}`, label: g.name, icon: icon(g.id), action: grenadeAction(g.id), kind: 'grenade', grenade: g.id })),
  { id: PAUSE, label: 'Pause', icon: ICONS.pause, action: PAUSE, kind: 'tap' },
];

export const buttonElement = (id: string): string => `touch-${id}`;
