/** Every part of the screen a player can move. A new part is one entry here. */
import { buttonElement, PAUSE, TOUCH_BUTTONS } from '../touch/buttons';
import { STICK } from '../touch/layer';

export interface HudItem {
  id: string;
  label: string;
  /** the id of its element */
  element: string;
  /** only there with touch controls */
  touchOnly?: boolean;
  /** the player may take it off the screen */
  optional?: boolean;
  /** off until the player turns it on */
  offByDefault?: boolean;
}

const OPTIONAL_BUTTONS = new Set(['fireLeft', 'aim', 'jump', 'crouch', 'prone', 'reload']);

export const HUD_ITEMS: HudItem[] = [
  { id: 'stick', label: 'Move stick', element: STICK, touchOnly: true },
  ...TOUCH_BUTTONS.map((b): HudItem => ({
    id: b.id, label: b.label, element: buttonElement(b.id), touchOnly: true,
    optional: b.id !== PAUSE && OPTIONAL_BUTTONS.has(b.id), offByDefault: b.id === 'fireLeft',
  })),
  { id: 'loadout', label: 'Guns and health', element: 'loadout' },
  { id: 'minimap', label: 'Minimap', element: 'minimap', optional: true },
  { id: 'timer', label: 'Match timer', element: 'topbar' },
  { id: 'score', label: 'Score and kill list', element: 'corner' },
];
