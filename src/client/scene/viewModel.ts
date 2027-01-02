/** The arms and gun seen in first person. Drawn in its own scene, so it never pokes through walls. */
import * as THREE from 'three';
import { gripFor } from '../../content/grips';
import type { Grip, HandGrip } from '../../content/grips/types';
import { reloadFor } from '../../content/reloads';
import type { Triple } from '../../content/reloads/types';
import { AIMED_RECOIL } from '../../content/weapons/handling';
import { createArms, type HandPose } from './arms';
import { LOADED, type Assets, type GunId } from './assets';
import { RUN_TURN_RAD, runsWithGunDown } from './pose';
import { createReloadRig, type Holding, type ReloadRig } from './reload/rig';
import { aimPose } from './sights/aimPose';
import { redDotGlass } from './sights/redDot';

/** a throwable, held up in the right hand */
const ITEM_HOLD = { hip: [0.18, -0.17, -0.48], aim: [0.18, -0.17, -0.48], kick: 0 } as const;
/** items are drawn large in the world so they can be seen; this close to the eye they are not */
const HELD_SCALE = 0.55;
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** a launcher throws the hands back this many times as hard as a rifle shot */
const LAUNCH_KICK = 3;
/** how far up a gun must be before its sight can be looked through */
const SIGHTED = 0.9;

const vector = ([x, y, z]: Triple) => at(x, y, z);
/** the left hand when the thing needs only one: below and behind the view */
const AWAY: HandGrip = { wrist: [-0.3, -0.5, 0.12], fingers: [0.2, 0, -1], palm: [1, 0, 0], curl: 0.6 };

/** a grip's plain numbers as a pose of the arms */
function handPose(grip: HandGrip, support: number): HandPose {
  const own = [grip.middle, grip.ring, grip.pink].flatMap((joints) => (joints ?? [grip.curl, grip.curl, grip.curl]).map((c) => c - grip.curl));
  const wrist = vector(grip.wrist);
  if (grip.atSupport) wrist.z -= support;
  return {
    wrist, fingers: vector(grip.fingers), palm: vector(grip.palm), curl: grip.curl, extra: [0, 0, 0, ...own],
    point: grip.point?.map(vector), thumb: grip.thumb?.map(vector),
  };
}

function holding(model: THREE.Object3D, grip: Grip, support: number): Holding {
  const right = handPose(grip.right, support);
  const left = handPose(grip.left ?? AWAY, support);
  return { arms: createArms(model, right, left), right, left };
}

/** a copy of a thing that is not a gun, put where its grip says it sits in the hand */
function placed(source: THREE.Object3D, { object }: Grip): THREE.Object3D {
  const model = source.clone();
  if (!object) return model;
  model.scale.multiplyScalar(object.size);
  model.position.set(...object.at);
  model.rotation.set(...object.turn);
  return model;
}

/** the right hand under the item, the left one out of sight */
function carrying(model: THREE.Object3D): THREE.Group {
  const right: HandPose = { wrist: at(0.05, -0.1, 0.12), fingers: at(-0.25, 0.25, -1), palm: at(-0.4, 1, 0), curl: 0.55 };
  const left: HandPose = { wrist: at(-0.45, -0.5, 0.1), fingers: at(0.2, 0, -1), palm: at(1, 0, 0), curl: 0.6 };
  return createArms(model, right, left).group;
}

/** Without sky reflections, shiny metal is near black. */
function matte<T extends THREE.Object3D>(model: T): T {
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const dull = (m: THREE.MeshStandardMaterial) => Object.assign(m.clone(), { metalness: 0.25 });
    o.material = Array.isArray(o.material) ? o.material.map(dull) : dull(o.material as THREE.MeshStandardMaterial);
  });
  return model;
}

export function createViewModel(assets: Assets, high = true) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
  sun.position.set(0.5, 1, 0.4);
  scene.add(sun, new THREE.HemisphereLight(0xcfe3f5, 0x6b5a48, 1.5));
  const rig = new THREE.Group();
  scene.add(rig);

  let id: string | null = null;
  let kick = 0;
  let aimed = 0;
  let bob = 0;
  let swap = 0;
  let lowered = 0;
  let sinceShot = Infinity;
  const muzzle = new THREE.Object3D();
  // two hands on the ledge, shown in place of the gun while climbing
  const reach = (x: number): HandPose => ({ wrist: at(x, -0.1, -0.4), fingers: at(0, 0.5, -1), palm: at(0, -1, -0.3), curl: 0.5 });
  const grip = createArms(assets.arms, reach(0.17), reach(-0.17)).group;
  scene.add(grip);

  const isGun = (name: string): name is GunId => name in assets.guns;
  // built once per thing: switching must not create new GPU objects
  interface Held { objects: THREE.Object3D[]; reload: ReloadRig | null }
  const built = new Map<string, Held>();
  const shade = <T extends THREE.Object3D>(model: T): T => (high ? model : matte(model));
  const build = (next: string): Held => {
    if (isGun(next)) {
      const gun = assets.guns[next];
      const model = shade(gun.model.clone());
      if (gun.sight?.redDot) model.add(redDotGlass({ x: gun.sight.x, axis: gun.sight.y, ahead: gun.sight.redDot.ahead }));
      const held = holding(assets.arms, gripFor(next), gun.support);
      return { objects: [model, held.arms.group], reload: createReloadRig(reloadFor(next), model, shade(gun.spares.clone()), held) };
    }
    const launcher = assets.launchers[next];
    if (launcher) { // held in both hands like the rifle, with nothing to reload
      const grip = gripFor(next);
      return { objects: [shade(launcher.clone()), holding(assets.arms, grip, launcher.userData.support as number).arms.group], reload: null };
    }
    const grenade = assets.grenades[next];
    if (grenade) {
      const grip = gripFor(next);
      return { objects: [shade(placed(grenade, grip)), holding(assets.arms, grip, 0).arms.group], reload: null };
    }
    const source = assets.items[next];
    if (!source) return { objects: [], reload: null }; // nothing left to hold
    const model = source.clone();
    model.scale.multiplyScalar(HELD_SCALE);
    return { objects: [shade(model), carrying(assets.arms)], reload: null };
  };

  function equip(next: string): void {
    built.get(id ?? '')?.reload?.apply(null); // put away as it was, not in mid-reload
    id = next;
    rig.clear();
    if (!built.has(next)) built.set(next, build(next));
    const { objects } = built.get(next)!;
    if (objects.length) rig.add(...objects);
    const gun = isGun(next) ? assets.guns[next] : null;
    const mouth = assets.launchers[next]?.userData.mouth as Triple | undefined;
    if (mouth) muzzle.position.set(...mouth);
    else muzzle.position.set(0, gun?.barrel ?? 0, -(gun?.muzzle ?? 0));
    for (const object of objects) object.traverse((o) => { if (o.name === LOADED) o.visible = true; }); // a launcher comes out loaded
    rig.add(muzzle);
    swap = 1;
  }

  return {
    scene,
    camera,
    /** builds everything that can be held and shows it all to `draw` at once, so nothing is built on first use */
    warm(draw: () => void): void {
      const ids = new Set([assets.guns, assets.launchers, assets.grenades, assets.items].flatMap((kind) => Object.keys(kind)));
      const all = [...ids].flatMap((next) => {
        if (!built.has(next)) built.set(next, build(next));
        return built.get(next)!.objects;
      });
      rig.add(...all);
      draw();
      rig.remove(...all);
    },
    /** true once the gun is up and its sight is in front of the eye */
    sighted: (): boolean => aimed > SIGHTED,
    fire(): void {
      if (id === null) return;
      const launcher = id in assets.launchers;
      kick = launcher ? LAUNCH_KICK : 1;
      sinceShot = 0;
      // its rocket has left the tube
      if (launcher) for (const object of built.get(id)!.objects) object.traverse((o) => { if (o.name === LOADED) o.visible = false; });
    },
    /** muzzle position relative to the eye */
    muzzleOffset(): THREE.Vector3 {
      rig.updateMatrixWorld(true);
      return muzzle.getWorldPosition(new THREE.Vector3());
    },
    /** `reload` runs 0..1 over a reload, and is null otherwise */
    update(s: { weapon: string; aiming: boolean; speed: number; reload: number | null; aspect: number; climb: number | null; toss?: unknown }, dt: number): void {
      if (s.weapon !== id) equip(s.weapon);
      grip.visible = s.climb !== null;
      rig.visible = s.climb === null;
      // the hands reach up, then push down past the view as the body comes over
      if (s.climb !== null) grip.position.set(0, 0.16 - s.climb * 0.45, 0);
      if (s.climb !== null) swap = 1; // bring the gun back up afterwards
      const ease = (value: number, target: number, rate: number) => value + (target - value) * Math.min(1, dt * rate);
      aimed = ease(aimed, s.aiming ? 1 : 0, 14);
      const reloading = built.get(id!)!.reload?.apply(s.reload) ?? null;
      kick = ease(kick, 0, 12);
      lowered = ease(lowered, s.toss ? 1 : 0, 14); // out of the way while a throw is aimed
      swap = ease(swap, 0, 9);
      bob += dt * (s.speed > 0.3 ? 4 + s.speed : 1.2);
      sinceShot += dt;
      const sway = (s.speed > 0.3 ? 0.004 + s.speed * 0.0016 : 0.0015) * (1 - aimed * 0.85);
      const pose = isGun(id!) || id! in assets.grenades ? gripFor(id!) : ITEM_HOLD;
      const { hip, kick: strength } = pose;
      const aim = aimPose(pose, isGun(id!) ? assets.guns[id!].sight : undefined);
      // the gun jumps as much less while aiming as the view does
      const shove = kick * strength * (1 - aimed * (1 - AIMED_RECOIL));
      const mix = (i: number) => hip[i]! + (aim[i]! - hip[i]!) * aimed;
      const [dx, dy, dz] = reloading?.move ?? [0, 0, 0];
      const [rx, ry, rz] = reloading?.turn ?? [0, 0, 0];
      rig.position.set(
        mix(0) + Math.cos(bob) * sway + dx,
        mix(1) + Math.abs(Math.sin(bob)) * sway - swap * 0.25 - lowered * 0.17 + shove * 0.15 + dy,
        mix(2) + shove + dz,
      );
      // a run turns the gun aside, but not while the hands are busy reloading it
      const sprinting = runsWithGunDown(s.speed, sinceShot) && !s.aiming && s.reload === null ? 1 : 0;
      rig.rotation.set(shove * 1.6 + rx, sprinting * RUN_TURN_RAD + (1 - aimed) * 0.11 + ry, rz);
      camera.aspect = s.aspect;
      camera.updateProjectionMatrix();
    },
  };
}
