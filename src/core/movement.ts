import RAPIER from '@dimforge/rapier3d-compat';
import { createArena } from './arena';
import { climbStep, findLedge } from './climb';
import { FIRING_HOLD_SEC, GRAVITY, HEIGHT, JUMP_SPEED, PLAYER_RADIUS, SPEED, SPRINT_SLOW } from './constants';
import type { Body, InputCmd, MapDef, Vec3 } from './types';

export interface Mover { step(body: Body, cmd: InputCmd, dt: number): Body }

export const isSprinting = (cmd: InputCmd): boolean => cmd.sprint && !cmd.crouch && !cmd.prone && cmd.moveZ > 0;

/** lowest first: getting up goes one step along this list at a time */
const STANCES = ['prone', 'crouch', 'stand'] as const;
type Stance = (typeof STANCES)[number];

function pace(cmd: InputCmd, stance: Stance, firing: boolean): number {
  if (stance !== 'stand') return SPEED[stance];
  if (!isSprinting(cmd)) return SPEED.walk;
  return SPEED.sprint * Math.min(cmd.aim ? SPRINT_SLOW.aim : 1, firing ? SPRINT_SLOW.fire : 1);
}

let ready: Promise<void> | undefined;

export async function createMover(map: MapDef): Promise<Mover> {
  ready ??= RAPIER.init();
  await ready;
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  for (const b of map.boxes) {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(b.size.x / 2, b.size.y / 2, b.size.z / 2).setTranslation(b.center.x, b.center.y, b.center.z),
    );
  }
  const capsule = (height: number) =>
    world.createCollider(RAPIER.ColliderDesc.capsule(height / 2 - PLAYER_RADIUS, PLAYER_RADIUS).setTranslation(0, -1000, 0));
  // lying down is a capsule of no length, which is a ball
  const ball = world.createCollider(RAPIER.ColliderDesc.ball(PLAYER_RADIUS).setTranslation(0, -1000, 0));
  const shapes = { stand: capsule(HEIGHT.stand), crouch: capsule(HEIGHT.crouch), prone: ball };
  const controller = world.createCharacterController(0.01);
  controller.enableAutostep(0.35, 0.2, false);
  controller.enableSnapToGround(0.2);
  world.step(); // builds the query structure
  const isPlayer = new Set(Object.values(shapes).map((shape) => shape.handle));

  const arena = createArena(map.boxes);
  /** nobody leaves the floor, however far they jump or whatever they climb */
  const keepIn = (body: Body): Body => ({ ...body, pos: arena(body.pos, PLAYER_RADIUS) });

  /** no box in the space above the player between the heights `low` and `high` */
  const hasRoom = (p: Vec3, low: number, high: number): boolean =>
    !map.boxes.some(
      (b) =>
        Math.abs(p.x - b.center.x) < b.size.x / 2 + PLAYER_RADIUS &&
        Math.abs(p.z - b.center.z) < b.size.z / 2 + PLAYER_RADIUS &&
        b.center.y - b.size.y / 2 < p.y + high &&
        b.center.y + b.size.y / 2 > p.y + low,
    );

  /** going down always works; getting up stops at the first stance with no room */
  function stanceFor(body: Body, cmd: InputCmd): Stance {
    const wanted = STANCES.indexOf(cmd.prone ? 'prone' : cmd.crouch ? 'crouch' : 'stand');
    let at = STANCES.indexOf(body.prone ? 'prone' : body.crouched ? 'crouch' : 'stand');
    if (wanted <= at) return STANCES[wanted]!;
    while (at < wanted && hasRoom(body.pos, HEIGHT[STANCES[at]!], HEIGHT[STANCES[at + 1]!])) at++;
    return STANCES[at]!;
  }

  function move(body: Body, cmd: InputCmd, dt: number): Body {
    if (body.climb) return { velY: 0, crouched: false, prone: false, grounded: false, ...climbStep(body.climb, dt) };
    let grounded = body.grounded ?? true;
    let jumping = false;
    if (cmd.jump && grounded && !body.crouched && !body.prone && !cmd.prone) {
      const ledge = findLedge(body.pos, cmd.yaw, map.boxes);
      if (ledge) return { velY: 0, crouched: false, prone: false, grounded: false, ...climbStep({ from: body.pos, to: ledge, t: 0 }, dt) };
      jumping = true;
      grounded = false;
    }
    const stance = stanceFor(body, cmd);
    const collider = shapes[stance];
    const half = HEIGHT[stance] / 2;

    const firingLeft = cmd.fire ? FIRING_HOLD_SEC : Math.max(0, (body.firingLeft ?? 0) - dt);
    const speed = pace(cmd, stance, firingLeft > 0);
    const length = Math.max(1, Math.hypot(cmd.moveX, cmd.moveZ));
    const side = (cmd.moveX / length) * speed;
    const ahead = (cmd.moveZ / length) * speed;
    const sin = Math.sin(cmd.yaw);
    const cos = Math.cos(cmd.yaw);
    let velY = (jumping ? JUMP_SPEED : body.velY) - GRAVITY * dt;
    // snapping to the ground would cut a jump short
    if (grounded && velY <= 0) controller.enableSnapToGround(0.2);
    else controller.disableSnapToGround();
    const at = { x: body.pos.x, y: body.pos.y, z: body.pos.z };
    const sweep = (desired: Vec3) => {
      collider.setTranslation({ x: at.x, y: at.y + half, z: at.z });
      controller.computeColliderMovement(collider, desired, undefined, undefined, (other) => !isPlayer.has(other.handle));
      return controller.computedMovement();
    };
    const apply = (m: Vec3) => {
      at.x += m.x;
      at.y += m.y;
      at.z += m.z;
    };
    // walk and fall in separate passes: one combined pass stalls on large floors
    const walk = { x: (cos * side - sin * ahead) * dt, y: 0, z: (-sin * side - cos * ahead) * dt };
    let step: Vec3 = sweep(walk);
    const wanted = Math.hypot(walk.x, walk.z);
    if (grounded && Math.hypot(step.x, step.z) < wanted * 0.9) {
      // blocked: stepping up a stair only works when the sweep also presses down
      const climb: Vec3 = sweep({ x: walk.x, y: -0.003, z: walk.z });
      if (Math.hypot(climb.x, climb.z) > Math.hypot(step.x, step.z)) step = climb;
    }
    apply(step);
    // while climbing a step, do not pull the player straight back down
    if (grounded && step.y > 0.005) velY = 0;
    else {
      const fall = sweep({ x: 0, y: velY * dt, z: 0 });
      apply(fall);
      grounded = velY <= 0 && controller.computedGrounded();
      if (grounded) velY = 0;
      else if (velY > 0 && fall.y < velY * dt * 0.5) velY = 0; // bumped our head
    }
    collider.setTranslation({ x: 0, y: -1000, z: 0 });
    return { pos: at, velY, crouched: stance === 'crouch', prone: stance === 'prone', grounded, climb: null, firingLeft };
  }

  return { step: (body, cmd, dt) => keepIn(move(body, cmd, dt)) };
}
