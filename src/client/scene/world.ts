import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Box, MapDef, Vec3 } from '../../core/types';
import { buildContactShadows } from './contactShadows';
import { buildDecor } from './decor';
import { fxOn } from './fx';
import { createPuddles } from './surface/puddles';
import { surfaceVariation } from './surface/variation';
import { createFill } from './fill';
import type { Look } from './look';
import type { Part } from './lod';
import { mergeStatic } from './merge';
import { buildObjects } from './objects';
import { groundShade } from './shade';
import { aimSun, createShadowKeeper, SHADOW_LAYER, shadowCell } from './shadowKeeper';
import { createSight } from './sight';
import { facade, facadeShine, hazard } from './textures';
import { themes } from './themes';
import type { Theme } from './themes/types';
import { weathers } from './weather';

interface Style { material: THREE.MeshStandardMaterial; tile: number; shape?: (b: Box) => THREE.BufferGeometry }

function styles(look: Look): Record<string, Style> {
  const paintwork = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.6, ...p });
  const shine = facadeShine();
  return {
    container: { material: look.material('ribbed', { vertexColors: true, metalness: 0.25, roughness: 0.75 }), tile: 2.4 },
    deck: { material: look.material('plate', { metalness: 0.55, color: 0xaab2b8 }), tile: 2.5 },
    crate: { material: look.material('planks'), tile: 0 },
    stairs: { material: look.material('plate', { metalness: 0.55, color: 0xc4cacf }), tile: 1.5 },
    rail: { material: paintwork({ color: 0xd8dde0 }), tile: 1 },
    crane: { material: paintwork({ map: hazard() }), tile: 1.6 },
    dirt: { material: look.material('soil', { color: 0xb3a590 }), tile: 4 },
    sand: { material: look.material('soil', { color: 0xfff0c8 }), tile: 3 },
    concrete: { material: look.material('concrete'), tile: 3 },
    rubble: { material: look.material('rubble'), tile: 2.5 },
    street: { material: look.material('asphalt', { roughness: 0.75 }), tile: 6 },
    building: { material: paintwork({ map: facade(), roughnessMap: shine, metalnessMap: shine, vertexColors: true, metalness: 1, roughness: 1 }), tile: 3 },
    beam: { material: look.material('rust', { color: 0xd9703a, metalness: 0.6 }), tile: 2 },
    fence: { material: look.material('ribbed', { color: 0x93a1aa, metalness: 0.5 }), tile: 2.4 },
    pipe: {
      material: look.material('rust', { color: 0xaab4ba, metalness: 0.7, roughness: 0.6 }),
      tile: 0,
      shape: (b) => new THREE.CylinderGeometry(b.size.y / 2, b.size.y / 2, b.size.x, 24).rotateZ(Math.PI / 2),
    },
    trunk: {
      material: look.material('planks', { color: 0x6d5a48 }),
      tile: 0,
      shape: (b) => new THREE.CylinderGeometry(b.size.x * 0.32, b.size.x * 0.6, b.size.y, 10),
    },
    brick: { material: look.material('brick'), tile: 2.2 },
    render: { material: look.material('wall', { color: 0xc3c8ce }), tile: 2.5 },
    gravel: { material: look.material('rubble', { color: 0xc9bda8 }), tile: 3 },
    portacabin: { material: look.material('ribbed', { vertexColors: true, metalness: 0.4, roughness: 0.7 }), tile: 2.4 },
    /** painted plaster or metal in any colour: the box's own */
    paint: { material: look.material('wall', { vertexColors: true }), tile: 2.5 },
    default: { material: look.material('wall'), tile: 2 },
  };
}

/** A box whose texture repeats by real size, so large and small faces look alike. */
function boxGeometry({ size }: Box, tile: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(size.x, size.y, size.z);
  if (!tile) return g; // crates stretch one picture over each face
  const faces = [[size.z, size.y], [size.z, size.y], [size.x, size.z], [size.x, size.z], [size.x, size.y], [size.x, size.y]];
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const [w, h] = faces[Math.floor(i / 4)]!;
    uv.setXY(i, (uv.getX(i) * w!) / tile, (uv.getY(i) * h!) / tile);
  }
  return g;
}

function tint(g: THREE.BufferGeometry, color: number): void {
  const c = new THREE.Color(color);
  const count = g.getAttribute('position').count;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) data.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(data, 3));
}

/** Steel frames and top rails, drawn only, so containers read as containers. */
function containerTrim(b: Box): THREE.BufferGeometry[] {
  const { x, y, z } = b.size;
  const bar = 0.14;
  const out: THREE.BufferGeometry[] = [];
  const add = (w: number, h: number, d: number, px: number, py: number, pz: number) =>
    out.push(new THREE.BoxGeometry(w, h, d).translate(b.center.x + px, b.center.y + py, b.center.z + pz));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(bar, y, bar, (sx * x) / 2, 0, (sz * z) / 2);
  for (const sy of [-1, 1]) {
    for (const s of [-1, 1]) {
      add(x, bar, bar, 0, (sy * y) / 2, (s * z) / 2);
      add(bar, bar, z, (s * x) / 2, (sy * y) / 2, 0);
    }
  }
  // door locking bars on one short end
  const alongX = x > z;
  for (const k of [-0.55, -0.2, 0.2, 0.55]) {
    if (alongX) add(0.06, y - 0.3, 0.06, x / 2 + 0.04, 0, (k * z) / 1.4);
    else add(0.06, y - 0.3, 0.06, (k * x) / 1.4, 0, z / 2 + 0.04);
  }
  return out;
}

function buildMap(map: MapDef, look: Look, high: boolean, wet?: (kind: string, material: THREE.Material) => void): THREE.Group {
  const table = styles(look);
  for (const [kind, { material }] of Object.entries(table)) {
    // weak computers skip the bump and shading pictures
    if (!high) {
      material.normalMap = material.aoMap = null;
    }
    groundShade(material);
    if (high && fxOn) surfaceVariation(material);
    wet?.(kind, material);
  }
  const batches = new Map<string, THREE.BufferGeometry[]>();
  const trim: THREE.BufferGeometry[] = [];
  const push = (key: string, g: THREE.BufferGeometry) => batches.set(key, [...(batches.get(key) ?? []), g]);

  for (const b of map.boxes) {
    if (b.hidden) continue;
    const key = b.kind && table[b.kind] ? b.kind : 'default';
    const style = table[key]!;
    const g = style.shape?.(b) ?? boxGeometry(b, style.tile);
    g.translate(b.center.x, b.center.y, b.center.z);
    if (style.material.vertexColors) tint(g, b.color ?? 0xffffff);
    push(key, g);
    if (b.kind === 'container' || b.kind === 'portacabin') trim.push(...containerTrim(b));
  }

  const group = new THREE.Group();
  const addMesh = (parts: THREE.BufferGeometry[], material: THREE.Material) => {
    const mesh = new THREE.Mesh(mergeGeometries(parts), material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };
  for (const [key, parts] of batches) addMesh(parts, table[key]!.material);
  if (trim.length) addMesh(trim, new THREE.MeshStandardMaterial({ color: 0x2b2f33, metalness: 0.5, roughness: 0.6 }));
  return group;
}

/** `high` adds shadows, bumps, light bounced off the sky, and weather. */
export function createWorld(map: MapDef, look: Look, models: Map<string, Part[]>, high: boolean) {
  const scene = new THREE.Scene();
  const theme = themeOf(map);
  const half = Math.max(...map.boxes.map((b) => Math.abs(b.center.x) + b.size.x / 2));
  const scenery = theme.scenery(half, look);
  mergeStatic(scenery.object);
  const weather = high ? weathers[theme.weather]?.() : undefined;
  const objects = buildObjects(map, models, high);
  const fx = high && fxOn;
  const puddles = fx && theme.puddles ? createPuddles(map.boxes, half) : undefined;
  const wet = puddles && ((kind: string, material: THREE.Material) => { if (theme.puddles!.includes(kind)) puddles(material); });
  if (fx) scene.add(buildContactShadows(map.props ?? [], models));
  scene.add(objects.object, buildMap(map, look, high, wet), scenery.object, buildDecor(map.decor ?? [], look));
  if (weather) scene.add(weather.object);
  // with no sky to reflect, metal looks black, so weak computers get dull paint instead
  if (!high) {
    scene.traverse((o) => {
      const material = (o as THREE.Mesh).material;
      if (material instanceof THREE.MeshStandardMaterial) material.metalness = Math.min(material.metalness, 0.25);
    });
  }
  scene.background = look.sky;
  scene.backgroundIntensity = theme.skyLight.backdrop;
  if (high) {
    scene.environment = look.sky;
    scene.environmentIntensity = theme.skyLight.bounce;
  } else scene.add(new THREE.HemisphereLight(0xcfe3f5, 0x8a745c, 1.7)); // much cheaper than sky reflections
  scene.fog = new THREE.Fog(theme.fog.color, theme.fog.near, theme.fog.far);

  const sun = new THREE.DirectionalLight(theme.sun.color, theme.sun.strength);
  sun.castShadow = high;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 220 });
  sun.shadow.radius = fxOn ? 2.5 : 1; // how soft the edge of a shadow is, in shadow map points
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.autoUpdate = false; // drawn again only when it would look different
  sun.shadow.camera.layers.enable(SHADOW_LAYER);
  scene.add(sun, sun.target);
  const fill = createFill(theme.fill, look.sunDirection);
  if (fill) scene.add(fill);

  const sight = createSight();
  const keep = createShadowKeeper();
  const ball = new THREE.Sphere(new THREE.Vector3(), 2);
  /** keeps the shadows round the viewer, and draws them again when they would have changed */
  function shade(at: THREE.Vector3, movers: Vec3[], still: string): void {
    const centre = shadowCell(at);
    const patch = aimSun(sun, look.sunDirection, centre);
    if (!high) return;
    const moving = movers.some((p) => {
      ball.center.set(p.x, p.y + 1, p.z);
      return patch.intersectsSphere(ball);
    });
    const { moved, redraw } = keep(centre, moving, still);
    if (moved) objects.cast(patch);
    sun.shadow.needsUpdate ||= redraw;
  }

  return {
    scene,
    sight,
    /** draw the shadows again with the next frame, whether or not anything seems to have changed */
    reshade(): void {
      sun.shadow.needsUpdate = high;
    },
    /** call once the camera is placed, before asking what is in sight */
    look(camera: THREE.PerspectiveCamera): void {
      sight.look(camera);
      objects.cull(camera, sight.view);
    },
    /**
     * Keeps shadows sharp around the viewer, and the air and water moving. `movers` are the feet of
     * things in sight that cast shadows and move, and `still` names what lies about.
     */
    follow(camera: THREE.PerspectiveCamera, dt: number, movers: Vec3[], still: string, at = camera.position): void {
      shade(at, movers, still);
      if (weather) {
        // no rain under a roof or a floor above the viewer
        weather.object.visible = !map.boxes.some((b) => b.center.y - b.size.y / 2 > at.y && Math.abs(b.center.x - at.x) < b.size.x / 2 && Math.abs(b.center.z - at.z) < b.size.z / 2);
        weather.update(dt, at);
      }
      scenery.update?.(performance.now() / 1000);
    },
  };
}

export const themeOf = (map: MapDef): Theme => themes[map.theme ?? 'cargo'] ?? themes.cargo!;
