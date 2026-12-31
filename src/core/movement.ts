import RAPIER from '@dimforge/rapier3d-compat';
import { createArena } from './arena';
import { climbStep, findLedge } from './climb';
import { FIRING_HOLD_SEC, GRAVITY, HEIGHT, JUMP_SPEED, PLAYER_RADIUS, SPEED, SPRINT_SLOW } from './constants';
import type { Body, Climb, InputCmd, MapDef, Vec3 } from './types';

export interface Mover { step(body: Body, cmd: InputCmd, dt: number): Body }

export const isSprinting = (cmd: InputCmd): boolean => cmd.sprint && !cmd.crouch && cmd.moveZ > 0;

function pace(cmd: InputCmd, crouched: boolean, firing: boolean): number {
  if (crouched) return SPEED.crouch;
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
  const shapes = { stand: capsule(HEIGHT.stand), crouch: capsule(HEIGHT.crouch) };
  const controller = world.createCharacterController(0.01);
  controller.enableAutostep(0.35, 0.2, false);
  controller.enableSnapToGround(0.2);
  world.step(); // builds the query structure
  const isPlayer = new Set([shapes.stand.handle, shapes.crouch.handle]);

  const arena = createArena(map.boxes);
  /** nobody leaves the floor, however far they jump or whatever they climb */
  const keepIn = (body: Body): Body => ({ ...body, pos: arena(body.pos, PLAYER_RADIUS) });

  const hasHeadroom = (p: Vec3): boolean =>
    !map.boxes.some(
      (b) =>
        Math.abs(p.x - b.center.x) < b.size.x / 2 + PLAYER_RADIUS &&
        Math.abs(p.z - b.center.z) < b.size.z / 2 + PLAYER_RADIUS &&
        b.center.y - b.size.y / 2 < p.y + HEIGHT.stand &&
        b.center.y + b.size.y / 2 > p.y + HEIGHT.crouch,
    );

  const climbing = (climb: Climb, dt: number): Body => ({ velY: 0, crouched: climb.low ?? false, grounded: false, ...climbStep(climb, dt) });

  function move(body: Body, cmd: InputCmd, dt: number): Body {
    if (body.climb) return climbing(body.climb, dt);
    let grounded = body.grounded ?? true;
    let jumping = false;
    if (cmd.jump && grounded && !(body.crouched && cmd.crouch)) {
      const ledge = findLedge(body.pos, cmd.yaw, map.boxes);
      if (ledge) {
        const { low, ...to } = ledge;
        return climbing({ from: body.pos, to, t: 0, ...(low && { low }) }, dt);
      }
      jumping = true;
      grounded = false;
    }
    const crouched = cmd.crouch || (body.crouched && !hasHeadroom(body.pos));
    const collider = crouched ? shapes.crouch : shapes.stand;
    const half = (crouched ? HEIGHT.crouch : HEIGHT.stand) / 2;

    const firingLeft = cmd.fire ? FIRING_HOLD_SEC : Math.max(0, (body.firingLeft ?? 0) - dt);
    const speed = pace(cmd, crouched, firingLeft > 0);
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
    return { pos: at, velY, crouched, grounded, climb: null, firingLeft };
  }

  return { step: (body, cmd, dt) => keepIn(move(body, cmd, dt)) };
}
