/** Short lived things: tracers, sparks, blood, bullet holes and muzzle flashes. All pooled. */
import * as THREE from 'three';
import type { Vec3 } from '../../core/types';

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

interface Live { object: THREE.Object3D; life: number; max: number; velocity?: THREE.Vector3; gravity?: number; fade?: THREE.Material; alpha?: number }
const MAX_HOLES = 150;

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
  const puff = new THREE.IcosahedronGeometry(0.8, 1);

  // never disposed: keeps the shaders compiled between shots
  const keep = [new THREE.SpriteMaterial({ map: flashMap, blending: THREE.AdditiveBlending, depthWrite: false })];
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

  return {
    tracer(from: THREE.Vector3, to: THREE.Vector3): void {
      const material = new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      const object = new THREE.Mesh(tracerShape, material);
      object.position.lerpVectors(from, to, 0.5);
      object.scale.z = from.distanceTo(to);
      object.lookAt(to);
      add({ object, fade: material, life: 0.14 });
    },
    flash(pos: THREE.Vector3, size: number): void {
      const object = new THREE.Sprite(Object.assign(keep[0]!.clone(), { rotation: Math.random() * 6 }));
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
      // the cloud itself is drawn from the snapshot, in smoke.ts
      if (kind === 'smoke') return burst(p, up, dust, 20, 2.5);
      if (kind === 'flash') {
        this.flash(p, 9);
        return burst(p, up, sparks, 30, 7);
      }
      this.flash(p, 5);
      burst(p, up, sparks, 40, 9);
      burst(p, up, dust, 50, 5);
      for (let i = 0; i < 10; i++) {
        const material = new THREE.MeshBasicMaterial({ color: 0x6b655d, transparent: true, opacity: 0.4, depthWrite: false });
        const object = new THREE.Mesh(puff, material);
        object.position.copy(p).add(new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5).multiplyScalar(2));
        object.scale.setScalar(0.5 + Math.random() * 0.8);
        add({ object, fade: material, alpha: 0.4, life: 0.8 + Math.random(), velocity: new THREE.Vector3(0, 0.9, 0) });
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
        if (item.fade) item.fade.opacity = (item.life / item.max) * (item.alpha ?? 1);
        return true;
      });
    },
  };
}
export type Effects = ReturnType<typeof createEffects>;
