import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PROPS } from '../../content/props';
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

/** a copy of a model in another colour, with materials of its own, so the first one keeps its look */
function tinted(source: THREE.Object3D, color: number): THREE.Object3D {
  const model = source.clone();
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const paint = (m: THREE.MeshStandardMaterial) => {
      const copy = m.clone();
      copy.color.set(color);
      return copy;
    };
    o.material = Array.isArray(o.material) ? o.material.map(paint) : paint(o.material as THREE.MeshStandardMaterial);
  });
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
  const props = new Map(await Promise.all(propIds.map(async (id, i) => [id, await prepareParts(rest[gunIds.length + i]!.scene)] as const)));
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
    // smoke comes first: it copies the flash model before that one is moved
    grenades: { smoke: prepareThrown(tinted(flash!.scene, 0x6f7d6a), 0.2, tall), frag: prepareThrown(frag!.scene, 0.17, tall), flash: prepareThrown(flash!.scene, 0.2, tall) },
    items,
    props,
  };
}
