import { createRegistry } from '../../core/registry';
import type { GrenadeDef } from '../../core/grenades';
import { flash } from './flash';
import { frag } from './frag';
import { smoke } from './smoke';

/** Add a grenade by registering it here and in GRENADE_IDS; give it a default key in `client/controls/actions.ts`. */
export const grenades = createRegistry<GrenadeDef>();
[frag, flash, smoke].forEach((g) => grenades.register(g));

export const GRENADE_IDS = [frag.id, flash.id, smoke.id];
