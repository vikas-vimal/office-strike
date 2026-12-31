import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { weapons } from '../../content/weapons';
import type { PlayerSnapshot } from '../../core/types';
import type { ClipName } from './clips';
import type { Assets, GunId } from './assets';
import { joinedParts } from './merge';
import { isRunning, runsWithGunDown } from './pose';

const HEIGHT = 1.76;
// stand-in for a real prone animation: the model is tipped forward and slid back to lie behind `pos`
const PRONE_TILT = -1.36;
const PRONE_BACK_M = 1.72;
const UPPER = /spine|neck|head|shoulder|arm|hand/i;
/** a slight tint each, so players can be told apart without looking painted */
const TINTS = [0xffffff, 0xd9c7a0, 0xb9c4cf, 0xc9a98c, 0xb5ccb0, 0xa9a9a2];

/** Splits a clip into the legs or the arms, so a soldier can run while aiming. */
function half(clip: THREE.AnimationClip, upper: boolean, name: string): THREE.AnimationClip {
  return new THREE.AnimationClip(name, clip.duration, clip.tracks.filter((t) => UPPER.test(t.name.split('.')[0]!) === upper));
}

function prepareClips(all: THREE.AnimationClip[]) {
  const get = (name: ClipName) => {
    const clip = THREE.AnimationClip.findByName(all, name);
    if (!clip) throw new Error(`missing animation: ${name}`);
    return clip;
  };
  return {
    idle: half(get('Pistol_Idle_Loop'), false, 'idle'),
    jog: half(get('Jog_Fwd_Loop'), false, 'jog'),
    sprint: half(get('Sprint_Loop'), false, 'sprint'),
    crouchIdle: half(get('Crouch_Idle_Loop'), false, 'crouchIdle'),
    crouchWalk: half(get('Crouch_Fwd_Loop'), false, 'crouchWalk'),
    aim: half(get('Pistol_Aim_Neutral'), true, 'aim'),
    aimUp: half(get('Pistol_Aim_Up'), true, 'aimUp'),
    aimDown: half(get('Pistol_Aim_Down'), true, 'aimDown'),
    runArms: half(get('Sprint_Loop'), true, 'runArms'),
    reload: half(get('Pistol_Reload'), true, 'reload'),
    jump: half(get('Jump_Loop'), false, 'jump'),
    climb: half(get('Jump_Start'), false, 'climb'),
    death: get('Death01'),
  };
}
type Legs = 'idle' | 'jog' | 'sprint' | 'crouchIdle' | 'crouchWalk' | 'jump' | 'climb';

export function createSoldierFactory(assets: Assets) {
  const clips = prepareClips(assets.clips);
  const tinted = new Map<string, THREE.Material>();

  return function createSoldier(shirtIndex: number) {
    const root = new THREE.Group();
    const model = SkeletonUtils.clone(assets.soldier);
    model.rotation.y = Math.PI; // the source faces +Z, the game looks down -Z
    root.add(model);

    const tint = TINTS[shirtIndex % TINTS.length]!;
    const bones = new Map<string, THREE.Object3D>();
    model.traverse((o) => {
      if (o instanceof THREE.Bone) bones.set(o.name, o);
      if (!(o instanceof THREE.SkinnedMesh)) return;
      const base = o.material as THREE.MeshStandardMaterial;
      const key = `${tint}:${base.uuid}`;
      if (!tinted.has(key)) tinted.set(key, Object.assign(base.clone(), { color: new THREE.Color(tint) }));
      o.material = tinted.get(key)!;
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
    });
    root.updateMatrixWorld(true);
    const tall = new THREE.Box3().setFromObject(model, true).max.y;
    model.scale.multiplyScalar(HEIGHT / tall);

    const mixer = new THREE.AnimationMixer(model);
    const actions = Object.fromEntries(Object.entries(clips).map(([k, c]) => [k, mixer.clipAction(c)])) as Record<keyof typeof clips, THREE.AnimationAction>;
    actions.death.setLoop(THREE.LoopOnce, 1).clampWhenFinished = true;
    actions.reload.setLoop(THREE.LoopOnce, 1).clampWhenFinished = true;

    // Pose the soldier once, then put the gun in the right hand where it sits in that pose.
    actions.idle.play();
    actions.aim.play();
    mixer.update(0);
    root.updateMatrixWorld(true);
    const hand = bones.get('RightHand')!;
    const holder = new THREE.Group();
    holder.position.copy(hand.getWorldPosition(new THREE.Vector3())).add(new THREE.Vector3(0, -0.02, -0.07));
    root.add(holder);
    root.updateMatrixWorld(true);
    hand.attach(holder);
    // the barrel points where the soldier looks, whatever the angle of the wrist. Worked out here, in the
    // aiming pose: a gun taken up in mid-reload or mid-run must not take its angle from that
    holder.quaternion.copy(hand.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(root.getWorldQuaternion(new THREE.Quaternion())));
    holder.scale.setScalar(1 / hand.getWorldScale(new THREE.Vector3()).x);

    let inHand: string | null = null;
    let legs: Legs = 'idle';
    let armsRunning = false;
    let reloading = ''; // the gun being reloaded
    let busy = 0; // how far the arms have gone over to reloading
    let sinceShot = Infinity;
    let dead = false;
    const last = new THREE.Vector3();
    let speed = 0;
    for (const a of [actions.aimUp, actions.aimDown, actions.runArms]) a.play().setEffectiveWeight(0);

    const restart = () => {
      mixer.stopAllAction();
      for (const k of ['idle', 'aim', 'aimUp', 'aimDown', 'runArms'] as const) actions[k].reset().setEffectiveWeight(k === 'idle' || k === 'aim' ? 1 : 0).play();
      legs = 'idle';
      armsRunning = false;
      reloading = '';
      busy = 0;
    };

    return {
      root,
      dispose(): void {
        model.traverse((o) => { if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose(); });
      },
      muzzle: () => holder.getWorldPosition(new THREE.Vector3()),
      fired(): void { sinceShot = 0; },
      update(p: PlayerSnapshot, dt: number): void {
        if (p.weapon !== inHand) {
          inHand = p.weapon;
          holder.clear();
          const source = assets.guns[inHand as GunId]?.model ?? assets.items[inHand] ?? assets.grenades[inHand];
          if (source) holder.add(joinedParts(source).clone()); // nothing when the hands are empty
        }
        if (!p.alive) {
          if (!dead) {
            dead = true;
            mixer.stopAllAction();
            model.rotation.x = model.position.z = 0; // the death clip starts from upright
            actions.death.reset().play();
          }
          mixer.update(dt);
          return;
        }
        if (dead) {
          dead = false;
          restart();
          last.set(p.pos.x, p.pos.y, p.pos.z);
        }
        const moved = Math.hypot(p.pos.x - last.x, p.pos.z - last.z) / Math.max(dt, 1e-3);
        speed += (Math.min(moved, 12) - speed) * Math.min(1, dt * 8);
        last.set(p.pos.x, p.pos.y, p.pos.z);
        root.position.set(p.pos.x, p.pos.y, p.pos.z);
        root.rotation.y = p.yaw;

        const next: Legs = p.climb ? 'climb' : p.prone ? 'idle' : !p.grounded ? 'jump' : p.crouched ? (speed > 0.3 ? 'crouchWalk' : 'crouchIdle') : isRunning(speed) ? 'sprint' : speed > 0.4 ? 'jog' : 'idle';
        if (next !== legs) {
          actions[next].reset().setEffectiveWeight(1).fadeIn(0.15).play();
          actions[legs].fadeOut(0.15);
          legs = next;
        }
        sinceShot += dt;
        const gun = p.reloading && !p.climb ? p.weapon : '';
        // played once, stretched to the time this gun takes
        if (gun && gun !== reloading) actions.reload.reset().setDuration(weapons.get(gun).reloadSec).play();
        reloading = gun;
        busy += ((gun ? 1 : 0) - busy) * Math.min(1, dt * 14);
        const free = 1 - busy;
        armsRunning = next === 'sprint' && runsWithGunDown(speed, sinceShot); // the legs keep sprinting while the arms shoot
        const up = Math.max(0, Math.min(1, p.pitch / 1.2));
        const down = Math.max(0, Math.min(1, -p.pitch / 1.2));
        // climbing: gun away, arms reaching up for the ledge, body leaning into it
        holder.visible = !p.climb;
        model.rotation.x = p.climb ? -0.35 * Math.sin(Math.PI * p.climb.t) : p.prone ? PRONE_TILT : 0;
        model.position.z = p.prone ? PRONE_BACK_M : 0;
        actions.reload.setEffectiveWeight(busy);
        actions.runArms.setEffectiveWeight(armsRunning ? free : 0);
        actions.aim.setEffectiveWeight(armsRunning || p.climb || p.prone ? 0 : Math.max(0.001, 1 - up - down) * free);
        actions.aimUp.setEffectiveWeight(p.climb ? 1 : p.prone ? free : armsRunning ? 0 : up * free); // prone holds the gun up ahead, and reloads
        actions.aimDown.setEffectiveWeight(armsRunning || p.prone ? 0 : down * free);
        // legs keep pace with the ground, so feet do not slide
        actions[legs].timeScale = next === 'jog' ? Math.max(0.6, speed / 3.6) : next === 'sprint' ? speed / 6 : 1;
        mixer.update(dt);
      },
    };
  };
}
export type Soldier = ReturnType<ReturnType<typeof createSoldierFactory>>;
