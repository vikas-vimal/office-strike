/** Everything a player can bind a key to. A new action is one line here, plus what it does in `input.ts`. */
import { grenades } from '../../content/grenades';
import { inPlay } from '../../content/throwables';
import { weapons } from '../../content/weapons';

export interface ActionDef {
  id: string;
  label: string;
  /** default keys, at most two */
  keys: string[];
  /** the id this was saved under before, so a key the player chose carries over */
  formerly?: string;
}

const GRENADE_KEYS: Record<string, string> = { frag: 'KeyG', flash: 'KeyF' };

export const grenadeAction = (grenade: string): string => `grenade:${grenade}`;
export const weaponAction = (weapon: string): string => `weapon:${weapon}`;

export const ACTIONS: ActionDef[] = [
  { id: 'forward', label: 'Move forward', keys: ['KeyW'] },
  { id: 'back', label: 'Move back', keys: ['KeyS'] },
  { id: 'left', label: 'Move left', keys: ['KeyA'] },
  { id: 'right', label: 'Move right', keys: ['KeyD'] },
  { id: 'walk', label: 'Walk (hold; you run without it)', keys: ['ShiftLeft', 'ShiftRight'], formerly: 'sprint' },
  { id: 'crouch', label: 'Crouch', keys: ['KeyC'] },
  { id: 'prone', label: 'Lie down', keys: ['KeyZ'] },
  { id: 'jump', label: 'Jump, or climb what you face', keys: ['Space'] },
  { id: 'fire', label: 'Fire', keys: ['Mouse0'] },
  { id: 'aim', label: 'Aim (hold)', keys: ['KeyQ', 'Mouse2'] },
  { id: 'reload', label: 'Reload', keys: ['KeyR'] },
  { id: 'loot', label: 'Loot a bag', keys: ['KeyE'] },
  // one row per grenade; hold to aim it, let go to throw
  ...grenades.all().map((g) => ({ id: grenadeAction(g.id), label: `${g.name} (hold, then let go)`, keys: [GRENADE_KEYS[g.id] ?? ''] })),
  // one row per carried weapon, on the number keys
  ...weapons.all().map((w, slot) => ({ id: weaponAction(w.id), label: w.name, keys: [`Digit${slot + 1}`] })),
  // the slot after the guns; pressed again, it takes the next kind of grenade. Fire is hold to aim, let go to throw
  { id: 'throwables', label: `${inPlay.all().length ? 'Grenades and throwables' : 'Take out a grenade'} (again for next)`, keys: [`Digit${weapons.all().length + 1}`] },
  { id: 'scoreboard', label: 'Scoreboard', keys: ['Tab'] },
];
