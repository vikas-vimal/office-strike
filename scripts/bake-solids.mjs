/**
 * Makes the walking and bullet boxes of the vehicles from their models, so that what stops a bullet is
 * what is drawn. Each model is cut into small columns, each column gets the height of the mesh in it, and
 * equal neighbours are joined. How to run it: "Keeping assets small" in the README.
 */
import { writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const VEHICLES = ['car-sedan-white', 'car-red', 'car-sedan-brown', 'car-wagon', 'car-crashed', 'car-van-small', 'covered-car', 'wreck-police', 'wreck-burnt', 'wreck-derby', 'truck-ural', 'truck-kamaz', 'truck-army', 'truck-dump', 'truck-dumper', 'truck-box', 'trailer', 'pickup', 'sedan-grey', 'coupe-red', 'van-zuk', 'van-black'];
const CELL = 0.36; // metres across one column
const STEP = 0.2; // heights are rounded to this, so that near-equal columns join
const GROUND = 0.1; // anything flatter than this is the ground patch of a scan
const GAP = 0.3; // room under a body that is worth leaving open

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const round = (n) => Math.round(n * 1000) / 1000;

/** points spread over every triangle, closer together than half a column */
async function surface(id) {
  const doc = await io.read(new URL(`../public/assets/models/${id}.glb`, import.meta.url).pathname);
  const points = [];
  for (const node of doc.getRoot().listNodes()) {
    const m = node.getWorldMatrix();
    for (const prim of node.getMesh()?.listPrimitives() ?? []) {
      const at = prim.getAttribute('POSITION');
      const index = prim.getIndices();
      const vertex = (i) => {
        const [x, y, z] = at.getElement(index ? index.getScalar(i) : i, []);
        return [0, 1, 2].map((r) => m[r] * x + m[r + 4] * y + m[r + 8] * z + m[r + 12]);
      };
      for (let i = 0; i < (index ?? at).getCount(); i += 3) {
        const [a, b, c] = [vertex(i), vertex(i + 1), vertex(i + 2)];
        const longest = Math.max(Math.hypot(...a.map((v, k) => v - b[k])), Math.hypot(...a.map((v, k) => v - c[k])), Math.hypot(...b.map((v, k) => v - c[k])));
        const n = Math.max(1, Math.ceil(longest / (CELL / 3)));
        for (let u = 0; u <= n; u++) for (let v = 0; u + v <= n; v++) points.push(a.map((s, k) => s + ((b[k] - s) * u + (c[k] - s) * v) / n));
      }
    }
  }
  return points;
}

function solids(points) {
  const body = points.filter((p) => p[1] > GROUND);
  const span = (k) => body.reduce(([lo, hi], p) => [Math.min(lo, p[k]), Math.max(hi, p[k])], [Infinity, -Infinity]);
  const [[x0, x1], [z0, z1]] = [span(0), span(2)];
  const nx = Math.ceil((x1 - x0) / CELL), nz = Math.ceil((z1 - z0) / CELL);
  const [w, d] = [(x1 - x0) / nx, (z1 - z0) / nz];
  const cells = Array.from({ length: nx * nz }, () => null);
  for (const [x, y, z] of body) {
    const i = Math.min(nx - 1, Math.floor((x - x0) / w)) + nx * Math.min(nz - 1, Math.floor((z - z0) / d));
    const cell = (cells[i] ??= { low: y, high: y });
    cell.low = Math.min(cell.low, y);
    cell.high = Math.max(cell.high, y);
  }
  const keys = cells.map((c) => c && `${c.low < GAP ? 0 : Math.floor(c.low / STEP)}:${Math.max(1, Math.round(c.high / STEP))}`);
  const out = [];
  // the largest rectangle of equal columns is taken first, so there are few boxes
  for (;;) {
    let best = null;
    for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
      const key = keys[x + nx * z];
      if (!key) continue;
      let wide = nx - x;
      for (let deep = 1; z + deep <= nz; deep++) {
        let run = 0;
        while (run < wide && keys[x + run + nx * (z + deep - 1)] === key) run++;
        if (!(wide = run)) break;
        if (!best || wide * deep > best.wide * best.deep) best = { x, z, wide, deep, key };
      }
    }
    if (!best) return out;
    const [low, high] = best.key.split(':').map((n) => n * STEP);
    out.push([x0 + (best.x + best.wide / 2) * w, z0 + (best.z + best.deep / 2) * d, low, best.wide * w, high - low, best.deep * d].map(round));
    for (let z = best.z; z < best.z + best.deep; z++) for (let x = best.x; x < best.x + best.wide; x++) keys[x + nx * z] = null;
  }
}

const lines = [];
for (const id of VEHICLES) {
  const points = await surface(id);
  const list = solids(points);
  const top = Math.max(...list.map((s) => s[2] + s[4]));
  console.log(id, list.length, 'boxes, top', round(top));
  lines.push(`  '${id}': [\n${list.map((s) => `    [${s.join(', ')}],`).join('\n')}\n  ],`);
}
writeFileSync(new URL('../src/content/vehicleSolids.ts', import.meta.url), `// Made by scripts/bake-solids.mjs from the models. Do not edit: run it again.
/** [x, z, bottom, width, height, depth] in metres, in the model's own space */
export const VEHICLE_SOLIDS = {
${lines.join('\n')}
} satisfies Record<string, [number, number, number, number, number, number][]>;
`);
