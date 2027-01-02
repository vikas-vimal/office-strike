import * as THREE from 'three';
import { bazooka } from '../content/grenades';
import { weapons } from '../content/weapons';
import { EYE } from '../core/constants';
import type { Body, MapDef, MatchEvent, PlayerSnapshot, SightDef, Snapshot, Vec3 } from '../core/types';
import type { Aim } from '../core/grenades';
import type { Assets } from './scene/assets';
import { createEffects } from './scene/effects';
import { fxOn } from './scene/fx';
import { createFrameFx } from './scene/post/frameFx';
import { createGl, fitToCanvas } from './scene/gl';
import { createLandingMark } from './scene/landingMark';
import { createThrowArc } from './scene/throwArc';
import { createLootBags } from './scene/lootBags';
import { createGrenadeProps, createItemProps, createPickupProps } from './scene/props';
import { createRockets } from './scene/rockets';
import { createSoldierFactory, type Soldier } from './scene/soldier';
import { createScopeBlur } from './scene/sights/scopeBlur';
import { createViewModel } from './scene/viewModel';
import { joinedParts } from './scene/merge';
import { drawAll, NOTHING, rehearsal, shadowSamples, type Props } from './scene/warmUp';
import type { Look } from './scene/look';
import { createWorld, themeOf } from './scene/world';

export const BASE_FOV = 78;
/** the scope's circle, as a share of the screen's shorter side; #scope in index.html draws its rim there */
export const SCOPE_RADIUS = 0.4;
const sightOf = (id: string): SightDef | undefined => weapons.all().find((w) => w.id === id)?.sight;
export interface View {
  me: Body;
  yaw: number;
  pitch: number;
  /** a gun id, a throwable id, or '' for empty hands */
  weapon: string;
  aiming: boolean;
  speed: number;
  /** 0..1 over a reload, null otherwise */
  reload: number | null;
  alive: boolean;
  /** 0..1 while climbing */
  climb: number | null;
  /** the grenade or item being aimed: how it will fly, and where it will end up */
  toss?: Aim | null;
}

export function createRenderer(canvas: HTMLCanvasElement, map: MapDef, assets: Assets, look: Look, quality: 'high' | 'low') {
  const renderer = createGl(canvas, quality);

  const world = createWorld(map, look, assets.props, quality === 'high');
  const camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.08, 1200);
  camera.rotation.order = 'YXZ';
  const gun = createViewModel(assets, quality === 'high');
  if (quality === 'high') {
    gun.scene.environment = look.sky;
    gun.scene.environmentIntensity = 0.5;
  }
  const scopeBlur = createScopeBlur(renderer);
  const frameFx = quality === 'high' && fxOn ? createFrameFx(renderer, themeOf(map).grade) : null;
  const effects = createEffects(world.scene);
  const landing = createLandingMark(world.scene);
  /** drawn last, over the hands */
  const overlay = new THREE.Scene();
  const arc = createThrowArc(overlay);
  const syncGrenades = createGrenadeProps(world.scene, assets.grenades);
  const syncBags = createLootBags(world.scene);
  const syncItems = createItemProps(world.scene, assets.items);
  const syncPickups = createPickupProps(world.scene, assets.launchers);
  const rockets = createRockets(world.scene, assets.grenades, effects, (kind) => (kind === bazooka.id ? bazooka.throwSpeed : 0));
  const makeSoldier = createSoldierFactory(assets);
  const soldiers = new Map<string, Soldier>();
  let myId = '';
  let flashAtMuzzle = false;
  /** where the things that move are, for their shadows; and a name for what lies still */
  let flying: Vec3[] = [];
  let lying = '';

  const vector = (v: Vec3) => new THREE.Vector3(v.x, v.y, v.z);
  /** my gun's muzzle, placed in the world */
  const myMuzzle = () => gun.muzzleOffset().applyQuaternion(camera.quaternion).add(camera.position);

  /** returns where the soldiers in sight stand; the others are not drawn at all */
  function syncSoldiers(players: PlayerSnapshot[], dt: number): Vec3[] {
    const seen = new Set<string>();
    const shown: Vec3[] = [];
    for (const [index, p] of players.entries()) {
      if (p.id === myId) continue;
      seen.add(p.id);
      let soldier = soldiers.get(p.id);
      if (!soldier) {
        soldier = makeSoldier(index);
        soldier.root.position.set(p.pos.x, p.pos.y, p.pos.z);
        soldiers.set(p.id, soldier);
        world.scene.add(soldier.root);
      }
      soldier.update(p, dt);
      // wide enough to take in the soldier's shadow and the gun
      soldier.root.visible = world.sight.sees(p.pos.x, p.pos.y + 1, p.pos.z, 4.5);
      if (soldier.root.visible) shown.push(p.pos);
    }
    for (const [id, soldier] of soldiers) {
      if (seen.has(id)) continue;
      world.scene.remove(soldier.root);
      soldier.dispose();
      soldiers.delete(id);
    }
    return shown;
  }

  /** puts what a snapshot says is on the map into the scene */
  function props(snap: Props): void {
    syncGrenades(snap.grenades.filter((g) => !rockets.flies(g.kind)));
    rockets.sync(snap.grenades.filter((g) => rockets.flies(g.kind)), performance.now() / 1000);
    syncBags(snap.bags, performance.now() / 1000);
    syncItems(snap.thrown);
    syncPickups(snap.pickups ?? [], performance.now() / 1000);
    flying = [...snap.grenades, ...snap.thrown.filter((i) => !i.lying)].map((i) => i.pos);
    lying = [...snap.bags.map((b) => `bag${b.id}`), ...snap.thrown.filter((i) => i.lying).map((i) => `item${i.id}`), ...(snap.pickups ?? []).map((b) => `pickup${b.id}`)].join();
  }

  /** draws everything a match can show, once, so that no shader is built while it is played (`warmUp.ts`) */
  function warm(): void {
    const [spawn] = map.spawns;
    camera.position.set(spawn!.x, spawn!.y + EYE.stand, spawn!.z);
    fitToCanvas(renderer, camera);
    world.look(camera);
    world.follow(camera, 0, [], '');
    const soldier = makeSoldier(0);
    const held = [assets.launchers, assets.grenades, assets.items].flatMap((kind) => Object.values(kind));
    const samples = new THREE.Group().add(soldier.root, ...effects.samples(), ...shadowSamples(), ...[...held, ...Object.values(assets.guns).map((g) => g.model)].map((m) => joinedParts(m).clone()));
    world.scene.add(samples);
    props(rehearsal({ grenades: Object.keys(assets.grenades), items: Object.keys(assets.items), pickups: Object.keys(assets.launchers) }, camera.position));
    // twice: three.js builds a shadow's shader for the lights of the frame before, and the first has none
    for (let frame = 0; frame < 2; frame++) {
      world.reshade();
      drawAll(renderer, world.scene, camera);
    }
    drawAll(renderer, overlay, camera);
    gun.warm(() => drawAll(renderer, gun.scene, gun.camera));
    scopeBlur.draw(SCOPE_RADIUS);
    frameFx?.draw(0);
    world.scene.remove(samples);
    soldier.dispose();
    props(NOTHING);
    world.reshade(); // the shadows just drawn are of things that are not there
    renderer.clear();
    renderer.render(world.scene, camera); // so the samples are never seen
  }
  warm();

  return {
    camera,
    props,
    events(events: MatchEvent[]): void {
      if (document.hidden) return; // nothing is drawn, so effects would only pile up
      for (const e of events) {
        if (e.type === 'shot') {
          if (e.by === myId) {
            gun.fire();
            flashAtMuzzle = true;
          } else {
            const shooter = soldiers.get(e.by);
            shooter?.fired();
            effects.flash(shooter?.muzzle() ?? vector(e.pos), 0.6);
          }
        } else if (e.type === 'throw' && assets.launchers[e.kind]) {
          // seen to leave the launcher's mouth, though the host fires it from the eye
          const mouth = e.by === myId ? myMuzzle() : (soldiers.get(e.by)?.muzzle() ?? vector(e.pos));
          rockets.launched(vector(e.pos), mouth, performance.now() / 1000);
          if (e.by === myId) {
            gun.fire();
            frameFx?.heat(performance.now() / 1000);
          }
        } else if (e.type === 'explode') {
          effects.explode(e.pos, e.kind);
        } else if (e.type === 'impact') {
          const from = e.by === myId ? myMuzzle() : (soldiers.get(e.by)?.muzzle() ?? vector(e.from));
          effects.tracer(from, vector(e.pos));
          if (e.surface !== 'none') effects.impact(e.pos, e.normal, e.surface);
        }
      }
    },
    /** returns what the player is looking through now, so the screen can draw its reticle */
    draw(view: View, players: PlayerSnapshot[], id: string, dt: number): SightDef['kind'] | null {
      myId = id;
      const aspect = fitToCanvas(renderer, camera);
      const eye = view.alive ? (view.me.crouched ? EYE.crouch : EYE.stand) : 0.5;
      const y = view.me.pos.y + eye;
      // ease the height, so stairs and crouching do not jolt the view
      const height = Math.abs(camera.position.y - y) > 2 ? y : camera.position.y + (y - camera.position.y) * Math.min(1, dt * 18);
      camera.position.set(view.me.pos.x, height, view.me.pos.z);
      camera.rotation.set(view.pitch, view.yaw, view.alive ? 0 : 0.35);
      const sight = view.aiming ? sightOf(view.weapon) : undefined;
      const fov = sight?.fov ?? BASE_FOV;
      // through a sight the eye is exactly where the shot starts, with no easing behind a jump or a step
      if (sight) camera.position.y = y;
      camera.fov += (fov - camera.fov) * Math.min(1, dt * 14);
      camera.updateProjectionMatrix();

      world.look(camera);
      world.follow(camera, dt, [...syncSoldiers(players, dt), ...flying], lying);
      const scoped = sight?.kind === 'scope';
      gun.update({ ...view, aspect }, dt);
      if (flashAtMuzzle) {
        camera.updateMatrixWorld();
        effects.flash(myMuzzle(), scoped ? 0.01 : 0.16);
        flashAtMuzzle = false;
      }
      rockets.update(performance.now() / 1000);
      effects.update(dt);
      landing.show(view.toss ?? null, camera.position);
      arc.show(view.toss?.flight ?? null, camera);
      renderer.clear();
      renderer.render(world.scene, camera);
      if (scoped) scopeBlur.draw(SCOPE_RADIUS);
      else if (view.alive) {
        renderer.clearDepth();
        renderer.render(gun.scene, gun.camera);
      }
      if (view.alive && view.toss) renderer.render(overlay, camera);
      frameFx?.draw(performance.now() / 1000);
      if (!view.alive || !sight) return null;
      return scoped || gun.sighted() ? sight.kind : null;
    },
    dispose(): void {
      scopeBlur.dispose();
      frameFx?.dispose();
      renderer.dispose();
    },
  };
}
export type Renderer = ReturnType<typeof createRenderer>;
