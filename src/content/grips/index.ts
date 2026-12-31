import { flash } from './flash';
import { frag } from './frag';
import { pistol } from './pistol';
import { rifle } from './rifle';
import { sniper } from './sniper';
import type { Grip } from './types';

/** Grips by weapon or grenade id. A new one adds one file and one entry here. */
const GRIPS: Record<string, Grip> = { rifle, sniper, pistol, frag, flash, smoke: flash };

/** a gun with no grip of its own is held like the rifle */
export const gripFor = (id: string): Grip => GRIPS[id] ?? rifle;
