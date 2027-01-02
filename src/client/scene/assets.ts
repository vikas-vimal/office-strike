import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PROPS, type PropId } from '../../content/props';
import { applyFinish } from './finish';
import { inPlay } from '../../content/throwables';
import type { ThrowableDef } from '../../core/throwables';
import { prepareParts, type Part } from './lod';
import { retargetClips } from './retarget';
import type { SightLine } from './sights/aimPose';
import { redDotSight } from './sights/redDot';
import { capTextures } from './textureCap';

interface GunShape {
  /** turn about the up axis that points the barrel to -Z */
  yaw: number;
  length: number;
  /** where the trigger hand holds it: share of the length from the back, and of the height from the bottom */
  grip: [number, number];
  /** height of the barrel, and place of the front hand, as shares too */
  barrel: number;
  support: number;
  /** parts of the file that are not the gun in the hand */
  drop?: RegExp;
  /**
   * The line the eye looks along when aiming: metres right of and above the grip, on the model as sized
   * above. For iron sights it is the line over their tips. `redDot` adds a red dot sight round that line,
   * `ahead` metres in front of the grip, clamped to the gun's top at height `seat`. A scoped gun needs none.
   */
  sight?: SightLine & { redDot?: { ahead: number; seat: number } };
}
const GUNS = {
  // the dot sits high enough to leave the old front sight under its window
  rifle: { yaw: 0, length: 0.92, grip: [0.3, 0.42], barrel: 0.8, support: 0.68, drop: /bullet|shell|ammo/i, sight: { x: -0.008, y: 0.204, redDot: { ahead: 0.1, seat: 0.134 } } },
  sniper: { yaw: Math.PI / 2, length: 1.2, grip: [0.3, 0.3], barrel: 0.62, support: 0.56, drop: /bullet/i },
  pistol: { yaw: Math.PI / 2, length: 0.23, grip: [0.2, 0.36], barrel: 0.85, support: 0.24, drop: /_b$|magazine|bullet/i, sight: { x: 0, y: 0.0855 } },
} satisfies Record<string, GunShape>;
export type GunId = keyof typeof GUNS;

/**
 * `muzzle` and `support` are metres ahead of the grip, `barrel` metres above it. `spares` are the dropped
 * parts of the file, such as a loose magazine, at the same scale: a reload may pick them up.
 */
export interface Gun { model: THREE.Group; spares: THREE.Group; muzzle: number; barrel: number; support: number; sight?: GunShape['sight'] }
export interface Assets {
  soldier: THREE.Object3D;
  clips: THREE.AnimationClip[];
  arms: THREE.Object3D;
  guns: Record<GunId, Gun>;
  grenades: Record<string, THREE.Object3D>;
  /** held and shown like a gun, but not one: the grip is at the origin and the tube points to -Z. `userData.support` is where the front hand holds it, in metres ahead of the grip, and `userData.mouth` where its rocket leaves */
  launchers: Record<string, THREE.Object3D>;
  /** throwables, by id */
  items: Record<string, THREE.Object3D>;
  props: Map<string, Part[]>;
}

/** Turns a gun model so its barrel points to -Z, with the grip at the origin. */
function prepareGun(raw: THREE.Object3D, shape: GunShape): Gun {
  const extra: [THREE.Object3D, THREE.Object3D][] = [];
  raw.traverse((o) => { if (shape.drop?.test(o.name)) extra.push([o, o.parent!]); });
  for (const [o] of extra) o.removeFromParent(); // they must not count towards the gun's size
  const turned = new THREE.Group();
  turned.add(raw);
  turned.rotation.y = shape.yaw;
  const measure = () => new THREE.Box3().setFromObject(turned, true);
  turned.scale.setScalar(shape.length / measure().getSize(new THREE.Vector3()).z);
  const box = measure();
  const size = box.getSize(new THREE.Vector3());
  const grip = new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y + size.y * shape.grip[1], box.max.z - size.z * shape.grip[0]);
  turned.position.sub(grip);
  turned.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
  const model = new THREE.Group();
  model.add(turned);
  // put each dropped part back where the file had it, then take it out again, keeping that place
  const spares = new THREE.Group();
  for (const [o, parent] of extra) parent.add(o);
  turned.updateMatrixWorld(true);
  for (const [o] of extra) spares.attach(o);
  // added after the gun is measured, so that it never changes the gun's size
  const sight = shape.sight;
  if (sight?.redDot) model.add(redDotSight({ x: sight.x, axis: sight.y, ...sight.redDot }));
  return { model, spares, sight, muzzle: size.z * (1 - shape.grip[0]), barrel: size.y * (shape.barrel - shape.grip[1]), support: size.z * (shape.support - shape.grip[0]) };
}

/**
 * A thing thrown by hand, shown a little larger than life and centred on itself, `size` metres along the
 * side that `measure` picks. `userData.lift` is how far to raise it so it sits on the ground.
 */
function prepareThrown(raw: THREE.Object3D, size: number, measure: (s: THREE.Vector3) => number): THREE.Object3D {
  const box = new THREE.Box3().setFromObject(raw, true);
  const full = box.getSize(new THREE.Vector3());
  const holder = new THREE.Group();
  raw.position.sub(box.getCenter(new THREE.Vector3()));
  raw.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
  holder.add(raw);
  holder.scale.setScalar(size / measure(full));
  const outer = new THREE.Group();
  outer.add(holder);
  outer.userData.lift = (full.y / 2) * holder.scale.y;
  return outer;
}
const tall = (s: THREE.Vector3) => s.y;
const longest = (s: THREE.Vector3) => Math.max(s.x, s.y, s.z);

/** The bazooka's rocket, made here: nose to +Z, which is the way it then points as it flies (`rockets.ts`). */
function rocket(): THREE.Object3D {
  const paint = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  const part = (shape: THREE.BufferGeometry, color: number, z: number) => {
    const mesh = new THREE.Mesh(shape.rotateX(Math.PI / 2), paint(color));
    mesh.position.z = z;
    return mesh;
  };
  const model = new THREE.Group();
  model.add(
    part(new THREE.CylinderGeometry(0.03, 0.03, 0.4, 12), 0x55613a, 0),
    part(new THREE.ConeGeometry(0.05, 0.16, 12), 0x2c2f2a, 0.28),
    part(new THREE.BoxGeometry(0.16, 0.1, 0.008), 0x2c2f2a, -0.16),
    part(new THREE.BoxGeometry(0.008, 0.1, 0.16), 0x2c2f2a, -0.16),
  );
  const thrown = prepareThrown(model, 0.6, longest);
  thrown.userData.pointed = true;
  return thrown;
}

/** the name of the parts of a launcher that are its loaded rocket */
export const LOADED = 'loaded';

/** The bazooka itself, made here in gun space: a tube on the shoulder with a loaded rocket showing at the front. */
function launcher(): THREE.Object3D {
  const paint = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.1 });
  const olive = paint(0x4d5836);
  const dark = paint(0x25282a);
  const wood = paint(0x6a4a2c);
  const TUBE_Y = 0.085;
  const model = new THREE.Group();
  /** a round part lying along the tube, from `back` to `front` metres ahead of the grip */
  const round = (from: number, to: number, back: number, front: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(to, from, front - back, 16).rotateX(-Math.PI / 2), material);
    mesh.position.set(0, TUBE_Y, -(back + front) / 2);
    model.add(mesh);
  };
  const box = (size: [number, number, number], at: [number, number, number], material: THREE.Material, lean = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.position.set(...at);
    mesh.rotation.x = lean;
    model.add(mesh);
  };
  round(0.075, 0.045, -0.42, -0.3, dark); // the flared back end
  round(0.045, 0.045, -0.3, 0.56, olive); // the tube
  round(0.05, 0.05, -0.22, 0.02, wood); // the wrap against the heat, by the cheek
  round(0.052, 0.052, 0.5, 0.56, dark); // the ring at the mouth
  const tube = model.children.length;
  round(0.03, 0.06, 0.56, 0.66, olive); // the rocket: its widening neck,
  round(0.06, 0.06, 0.66, 0.74, olive); // its body,
  round(0.06, 0.004, 0.74, 0.9, dark); // and its nose
  for (const part of model.children.slice(tube)) part.name = LOADED; // gone from the tube once it is fired
  box([0.03, 0.11, 0.042], [0, -0.035, 0.012], dark, 0.28); // the grip in the right hand
  box([0.034, 0.04, 0.13], [0, 0.03, -0.03], dark); // the trigger housing
  box([0.012, 0.05, 0.03], [-0.03, TUBE_Y + 0.062, -0.12], dark); // the sights
  box([0.012, 0.04, 0.02], [-0.03, TUBE_Y + 0.058, -0.42], dark);
  model.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
  model.userData.support = 0.34;
  model.userData.mouth = [0, TUBE_Y, -0.56]; // where the rocket is seen to leave
  return model;
}

/** an item with no model is drawn as a plain block */
function block({ block: shape }: ThrowableDef): THREE.Object3D {
  const [w, h, d] = shape!.size;
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: shape!.color, roughness: 0.9 }));
}

/** `maxTexture` shrinks larger pictures as each file arrives, to save a phone's memory */
export async function loadAssets(onProgress: (fraction: number) => void, maxTexture?: number): Promise<Assets> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gunIds = Object.keys(GUNS) as GunId[];
  const propIds = Object.keys(PROPS);
  const modelled = inPlay.all().filter((t) => t.model);
  const files = [
    'soldier/soldier', 'soldier/animations', 'models/arms', 'models/frag', 'models/flash',
    ...gunIds.map((id) => `models/${id}`), ...propIds.map((id) => `models/${id}`), ...modelled.map((t) => `models/${t.model}`),
  ];
  let done = 0;
  const loaded = await Promise.all(
    files.map((f) => loader.loadAsync(`/assets/${f}.glb`).then((v) => {
      if (maxTexture) capTextures(v.scene, maxTexture);
      onProgress(++done / files.length);
      return v;
    })),
  );
  const [soldier, animations, arms, frag, flash, ...rest] = loaded;
  const guns = Object.fromEntries(gunIds.map((id, i) => [id, prepareGun(rest[i]!.scene, GUNS[id])])) as Record<GunId, Gun>;
  const props = new Map(await Promise.all(propIds.map(async (id, i) => [id, await prepareParts(applyFinish(rest[gunIds.length + i]!.scene, PROPS[id as PropId].finish))] as const)));
  const models = rest.slice(gunIds.length + propIds.length);
  const items = Object.fromEntries(inPlay.all().map((t) => {
    const raw = t.model ? models[modelled.indexOf(t)]!.scene : block(t);
    return [t.id, prepareThrown(raw, t.size, longest)];
  }));
  return {
    soldier: soldier!.scene,
    clips: retargetClips(animations!.scene, animations!.animations, soldier!.scene),
    arms: arms!.scene,
    guns,
    grenades: { frag: prepareThrown(frag!.scene, 0.17, tall), flash: prepareThrown(flash!.scene, 0.2, tall), bazooka: rocket() },
    launchers: { bazooka: launcher() },
    items,
    props,
  };
}
