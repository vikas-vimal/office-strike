/**
 * Turns a downloaded vehicle into a game model: real size in metres, long side along x, wheels on the
 * ground, few triangles and small textures. How to run it: "Adding a vehicle" in the README.
 *   node scripts/import-vehicle.mjs <folder with the downloaded .glb files> [id ...]
 */
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, join, meshopt, metalRough, prune, simplify, textureCompress, transformMesh, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { VEHICLE_IMPORTS } from './vehicle-imports.ts';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const [from, ...only] = process.argv.slice(2);
if (!from) throw new Error('give the folder that holds the downloaded .glb files');

const multiply = (a, b) => Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((sum, k) => sum + a[k * 4 + (i % 4)] * b[Math.floor(i / 4) * 4 + k], 0));

for (const [id, set] of Object.entries(VEHICLE_IMPORTS)) {
  if (only.length && !only.includes(id)) continue;
  const doc = await io.read(`${from}/${id}.glb`);
  const root = doc.getRoot();
  for (const clip of root.listAnimations()) clip.dispose();
  for (const material of root.listMaterials()) {
    // see-through and layered paint cost a second pass or a heavier shader for little to see
    const clear = material.getExtension('KHR_materials_transmission');
    if (clear) material.setAlphaMode('BLEND').setBaseColorFactor([...material.getBaseColorFactor().slice(0, 3), 0.35]);
  }
  for (const extension of root.listExtensionsUsed()) if (/transmission|clearcoat|volume|sheen|iridescence/.test(extension.extensionName)) extension.dispose();

  await doc.transform(metalRough(), flatten(), dedup()); // the game does not read the old gloss materials
  // size and place: yaw about the up axis, then scale to the real length, then stand it on the ground
  const angle = ((set.yaw ?? 0) * Math.PI) / 180;
  const turn = [Math.cos(angle), 0, -Math.sin(angle), 0, 0, 1, 0, 0, Math.sin(angle), 0, Math.cos(angle), 0, 0, 0, 0, 1];
  const apply = (matrix) => {
    for (const node of root.listNodes()) {
      const mesh = node.getMesh();
      if (!mesh) continue;
      const own = mesh.listParents().filter((p) => p.propertyType === 'Node').length > 1 ? mesh.clone() : mesh;
      if (own !== mesh) node.setMesh(own);
      transformMesh(own, multiply(matrix, node.getWorldMatrix()));
      node.setMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    }
  };
  apply(turn);
  for (const node of root.listNodes()) node.setSkin(null);
  const scene = root.listScenes()[0];
  let bounds = getBounds(scene);
  const scale = set.length / (bounds.max[0] - bounds.min[0]);
  apply([scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, 1]);
  bounds = getBounds(scene);
  apply([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -(bounds.min[0] + bounds.max[0]) / 2, -bounds.min[1] - (set.sink ?? 0), -(bounds.min[2] + bounds.max[2]) / 2, 1]);

  const triangles = root.listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0);
  const keep = (set.triangles ?? 16000) / triangles;
  await doc.transform(
    join(),
    weld(),
    ...(keep < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio: keep, error: 0.01 })] : []),
    prune(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [set.texture ?? 512, set.texture ?? 512], quality: 85 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  await io.write(new URL(`../public/assets/models/${id}.glb`, import.meta.url).pathname, doc);
  const size = getBounds(scene);
  console.log(id, size.max.map((v, i) => (v - size.min[i]).toFixed(2)).join(' x '), 'm, was', triangles, 'triangles');
}
