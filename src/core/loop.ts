const MAX_CATCH_UP = 10;

export function createLoop(tickHz: number, step: (dtSec: number) => void) {
  const dt = 1 / tickHz;
  let pending = 0;
  return {
    /** seconds gone by that no step has taken in yet */
    pending: (): number => pending,
    advance(elapsedSec: number): number {
      pending += elapsedSec;
      let ran = 0;
      while (pending >= dt - 1e-9 && ran < MAX_CATCH_UP) {
        step(dt);
        pending -= dt;
        ran++;
      }
      if (ran === MAX_CATCH_UP) pending = 0; // drop the backlog after a long pause
      return ran;
    },
  };
}
