/** Short lived things: tracers, sparks, blood, bullet holes, muzzle flashes, smoke and fireballs. All pooled. */
import * as THREE from 'three';
import type { Vec3 } from '../../core/types';
import { smokePicture } from './smokePuff';

function glow(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,230,1)');
  r.addColorStop(0.3, 'rgba(255,190,60,0.9)');
  r.addColorStop(1, 'rgba(255,90,0,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

interface Live { object: THREE.Object3D; life: number; max: number; velocity?: THREE.Vector3; gravity?: number; fade?: THREE.Material; alpha?: number; /** how much larger it gets each second, as a share of its size */ grow?: number }
const MAX_HOLES = 150;
/** how wide a puff's picture is against the size asked for; its soft rim takes some of it */
const PUFF_WIDTH = 2.4;
/** bullet dust is left out past this many short lived things, so a long firefight stays cheap */
const BUSY = 120;

export function createEffects(scene: THREE.Scene) {
  let live: Live[] = [];
  const holes: THREE.Mesh[] = [];
  const flashMap = glow();
  const tracerShape = new THREE.CylinderGeometry(0.012, 0.012, 1, 4, 1, true).rotateX(Math.PI / 2);
  const chip = new THREE.BoxGeometry(0.035, 0.035, 0.035);
  const holeShape = new THREE.CircleGeometry(0.055, 10);
  const holeMaterial = new THREE.MeshBasicMaterial({ color: 0x0c0a08, transparent: true, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -4 });
  const sparks = new THREE.MeshBasicMaterial({ color: 0xffd27a });
  const dust = new THREE.MeshBasicMaterial({ color: 0x9a9186 });
  const blood = new THREE.MeshBasicMaterial({ color: 0x9b0f0f });

  // the short lived materials are copies of these. They are drawn once at the start and never disposed, so
  // their shaders stay built: a copy that is disposed would otherwise take the shader with it
  const keep = {
    flash: new THREE.SpriteMaterial({ map: flashMap, blending: THREE.AdditiveBlending, depthWrite: false }),
    smoke: new THREE.SpriteMaterial({ map: smokePicture(), transparent: true, depthWrite: false }),
    tracer: new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  };
  const smokeMaterial = (color: number, opacity: number) => {
    const material = keep.smoke.clone();
    material.color.set(color);
    material.opacity = opacity;
    material.rotation = Math.random() * 6;
    return material;
  };
  const add = (item: Omit<Live, 'max'>) => {
    scene.add(item.object);
    live.push({ ...item, max: item.life });
  };
  const burst = (pos: THREE.Vector3, normal: THREE.Vector3, material: THREE.Material, count: number, speed: number) => {
    for (let i = 0; i < count; i++) {
      const object = new THREE.Mesh(chip, material);
      object.position.copy(pos);
      object.scale.setScalar(0.5 + Math.random());
      const velocity = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).add(normal).multiplyScalar(speed * (0.4 + Math.random()));
      add({ object, velocity, gravity: 9.8, life: 0.25 + Math.random() * 0.35 });
    }
  };

  /** a ball of smoke that swells, drifts and fades */
  const smoke = (pos: THREE.Vector3, size: number, seconds: number, velocity: THREE.Vector3, color = 0x8a857d, alpha = 0.5, grow = 0.9) => {
    const material = smokeMaterial(color, alpha);
    const object = new THREE.Sprite(material);
    object.position.copy(pos);
    object.scale.setScalar(size * PUFF_WIDTH);
    add({ object, fade: material, alpha, life: seconds, velocity, grow });
  };
  /** a ball of fire that swells fast and is gone in a moment */
  const fire = (pos: THREE.Vector3, size: number, seconds: number) => {
    const object = new THREE.Sprite(Object.assign(keep.flash.clone(), { rotation: Math.random() * 6 }));
    object.position.copy(pos);
    object.scale.setScalar(size);
    add({ object, fade: object.material, life: seconds, grow: 2.5 });
  };

  return {
    /** one of each kind of thing drawn here, made from the materials that are kept, for the warm-up */
    samples(): THREE.Object3D[] {
      return [
        new THREE.Sprite(keep.flash),
        new THREE.Sprite(keep.smoke),
        new THREE.Mesh(tracerShape, keep.tracer),
        new THREE.Mesh(chip, sparks),
        new THREE.Mesh(holeShape, holeMaterial),
      ];
    },
    /** a flame to fix to something that burns, such as a rocket's tail. It stays until what it is fixed to goes */
    ember(size: number): THREE.Sprite {
      const object = new THREE.Sprite(keep.flash.clone());
      object.scale.setScalar(size);
      return object;
    },
    /** one puff of a smoke trail */
    puff(pos: THREE.Vector3, size: number, seconds: number): void {
      smoke(pos, size, seconds, new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.35, (Math.random() - 0.5) * 0.3));
    },
    /** a launcher going off: fire at its mouth, and the blast of smoke out of its back end */
    launch(mouth: THREE.Vector3, heading: THREE.Vector3): void {
      this.flash(mouth, 1.3);
      fire(mouth, 0.5, 0.18);
      const rear = mouth.clone().addScaledVector(heading, -1.4);
      for (let i = 0; i < 9; i++) {
        const velocity = heading.clone().multiplyScalar(-(2 + Math.random() * 4)).add(new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5));
        smoke(rear, 0.25 + Math.random() * 0.3, 0.7 + Math.random() * 0.6, velocity);
      }
    },
    tracer(from: THREE.Vector3, to: THREE.Vector3): void {
      const material = keep.tracer.clone();
      const object = new THREE.Mesh(tracerShape, material);
      object.position.lerpVectors(from, to, 0.5);
      object.scale.z = from.distanceTo(to);
      object.lookAt(to);
      add({ object, fade: material, life: 0.14 });
    },
    flash(pos: THREE.Vector3, size: number): void {
      const object = new THREE.Sprite(Object.assign(keep.flash.clone(), { rotation: Math.random() * 6 }));
      object.position.copy(pos);
      object.scale.setScalar(size);
      add({ object, fade: object.material, life: 0.05 });
    },
    impact(pos: Vec3, normal: Vec3, surface: 'world' | 'player'): void {
      const p = new THREE.Vector3(pos.x, pos.y, pos.z);
      const n = new THREE.Vector3(normal.x, normal.y, normal.z);
      if (surface === 'player') return burst(p, n, blood, 14, 2.2);
      burst(p, n, sparks, 6, 4);
      burst(p, n, dust, 8, 1.4);
      if (live.length < BUSY) smoke(p.clone().addScaledVector(n, 0.08), 0.09, 0.45, n.clone().multiplyScalar(0.5), 0xb3a999, 0.6, 2.5);
      const hole = new THREE.Mesh(holeShape, holeMaterial);
      hole.position.copy(p).addScaledVector(n, 0.006);
      hole.lookAt(p.clone().add(n));
      scene.add(hole);
      holes.push(hole);
      if (holes.length > MAX_HOLES) scene.remove(holes.shift()!);
    },
    /** fireball, smoke, flying debris and a scorch mark */
    explode(pos: Vec3, kind: string): void {
      const p = new THREE.Vector3(pos.x, pos.y + 0.2, pos.z);
      const up = new THREE.Vector3(0, 1, 0);
      if (kind === 'flash') {
        this.flash(p, 9);
        return burst(p, up, sparks, 30, 7);
      }
      if (kind === 'bazooka') {
        // a rocket: a fireball that rolls outwards, far more debris, and smoke that stands for seconds
        this.flash(p, 11);
        for (let i = 0; i < 7; i++) fire(p.clone().add(new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.7, Math.random() - 0.5).multiplyScalar(1.6)), 1.2 + Math.random(), 0.3 + Math.random() * 0.25);
        burst(p, up, sparks, 70, 14);
        burst(p, up, dust, 60, 8);
        for (let i = 0; i < 22; i++) {
          const from = p.clone().add(new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.5, Math.random() - 0.5).multiplyScalar(3.5));
          smoke(from, 0.9 + Math.random() * 1.2, 1.6 + Math.random() * 1.6, new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.8 + Math.random() * 1.2, (Math.random() - 0.5) * 1.2), 0x3d3a36, 0.65, 0.35); // it lasts, so it swells slowly
        }
        const burn = new THREE.Mesh(holeShape, holeMaterial);
        burn.rotation.x = -Math.PI / 2;
        burn.position.set(pos.x, pos.y + 0.012, pos.z);
        burn.scale.setScalar(34);
        scene.add(burn);
        holes.push(burn);
        return;
      }
      this.flash(p, 5);
      burst(p, up, sparks, 40, 9);
      burst(p, up, dust, 50, 5);
      for (let i = 0; i < 10; i++) {
        const from = p.clone().add(new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5).multiplyScalar(2));
        smoke(from, 0.4 + Math.random() * 0.6, 0.8 + Math.random(), new THREE.Vector3(0, 0.9, 0), 0x6b655d, 0.55, 0);
      }
      const scorch = new THREE.Mesh(holeShape, holeMaterial);
      scorch.rotation.x = -Math.PI / 2;
      scorch.position.set(pos.x, pos.y + 0.012, pos.z);
      scorch.scale.setScalar(16);
      scene.add(scorch);
      holes.push(scorch);
    },
    update(dt: number): void {
      live = live.filter((item) => {
        item.life -= dt;
        if (item.life <= 0) {
          scene.remove(item.object);
          item.fade?.dispose();
          return false;
        }
        if (item.velocity) {
          item.velocity.y -= (item.gravity ?? 0) * dt;
          item.object.position.addScaledVector(item.velocity, dt);
        }
        if (item.grow) item.object.scale.multiplyScalar(1 + item.grow * dt);
        if (item.fade) item.fade.opacity = (item.life / item.max) * (item.alpha ?? 1);
        return true;
      });
    },
  };
}
export type Effects = ReturnType<typeof createEffects>;
