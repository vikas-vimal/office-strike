/**
 * The host's time, as far behind as the others are shown. Snapshots do not arrive evenly, so the clock is
 * not set by each one, which would make everyone else jerk back and forth: it runs with the real clock and
 * only leans towards what each snapshot says.
 */

/** how much of the difference each snapshot takes out */
const LEAN = 0.1;
/** further off than this, something has happened to the host, and the clock jumps */
const JUMP_MS = 250;

export function createViewClock(delayMs: number) {
  let ahead: number | null = null; // the host's time less mine
  return {
    /** a snapshot made at `hostMs` has arrived at `localMs` */
    note(hostMs: number, localMs: number): void {
      const seen = hostMs - localMs;
      ahead = ahead === null || Math.abs(seen - ahead) > JUMP_MS ? seen : ahead + (seen - ahead) * LEAN;
    },
    /** the host time to show at `localMs` */
    at: (localMs: number): number => (ahead === null ? 0 : ahead + localMs - delayMs),
  };
}
