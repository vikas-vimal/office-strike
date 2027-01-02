/** Smooth movement of my own view between the steps of the game. */
import { TICK_HZ } from '../core/constants';
import type { Mover } from '../core/movement';
import type { Body, InputCmd } from '../core/types';

/** a view is never carried further than this past the last step: a late clock must not run on through the world */
const MAX_AHEAD_SEC = 2 / TICK_HZ;

/**
 * Where my body is `aheadSec` after its last step, going on as `cmd` says. The same movement the game steps
 * with works it out, so it stops at walls. It is for drawing only: nothing is kept.
 */
export function bodyNow(mover: Mover, body: Body, cmd: InputCmd | undefined, aheadSec: number): Body {
  if (!cmd || aheadSec <= 0) return body;
  return mover.step(body, { ...cmd, jump: false }, Math.min(aheadSec, MAX_AHEAD_SEC));
}
