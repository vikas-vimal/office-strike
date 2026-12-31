/**
 * A side view of a model as a white outline, for the inventory. It is drawn from the model itself, so a
 * new gun or grenade needs no picture of its own.
 */
import * as THREE from 'three';

/** device pixels for each screen pixel, so the line stays sharp */
const SHARP = 2;
const PAD = 3;
/** nothing is drawn larger than this, so a pistol does not look as big as a rifle */
const PIXELS_PER_METRE = 300;
const LINE = 1.2;
const FILL = 0.45;
const AROUND = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;

/**
 * Every triangle of the model seen from its right side, six numbers each. x runs towards the muzzle (-Z)
 * and y runs down, as on a screen. All run the same way round, so faces that overlap add up.
 */
export function sideTriangles(model: THREE.Object3D): number[] {
  const flat: number[] = [];
  const v = new THREE.Vector3();
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.visible) return;
    const position = o.geometry.getAttribute('position');
    const index = o.geometry.index;
    const count = index ? index.count : position.count;
    const corner = (i: number): [number, number] => {
      v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(o.matrixWorld);
      return [-v.z, -v.y];
    };
    for (let i = 0; i + 2 < count; i += 3) {
      const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
      const turned = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]) < 0;
      flat.push(...a, ...(turned ? c : b), ...(turned ? b : c));
    }
  });
  return flat;
}

function blank(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width * SHARP;
  canvas.height = height * SHARP;
  return { canvas, g: canvas.getContext('2d')! };
}

/** `width` and `height` are the most room it may take on screen. */
export function silhouette(model: THREE.Object3D, width: number, height: number): HTMLCanvasElement {
  const flat = sideTriangles(model);
  const bounds = { x: [Infinity, -Infinity], y: [Infinity, -Infinity] };
  for (let i = 0; i < flat.length; i += 2) {
    bounds.x = [Math.min(bounds.x[0]!, flat[i]!), Math.max(bounds.x[1]!, flat[i]!)];
    bounds.y = [Math.min(bounds.y[0]!, flat[i + 1]!), Math.max(bounds.y[1]!, flat[i + 1]!)];
  }
  const out = blank(width, height);
  out.canvas.style.width = `${width}px`;
  if (!flat.length) return out.canvas;
  const [w, h] = [bounds.x[1]! - bounds.x[0]!, bounds.y[1]! - bounds.y[0]!];
  const scale = Math.min((width - PAD * 2) / w, (height - PAD * 2) / h, PIXELS_PER_METRE) * SHARP;
  const x = (i: number) => (flat[i]! - bounds.x[0]! - w / 2) * scale + out.canvas.width / 2;
  const y = (i: number) => (flat[i]! - bounds.y[0]! - h / 2) * scale + out.canvas.height / 2;

  const mask = blank(width, height);
  mask.g.beginPath();
  for (let i = 0; i < flat.length; i += 6) {
    mask.g.moveTo(x(i), y(i + 1));
    mask.g.lineTo(x(i + 2), y(i + 3));
    mask.g.lineTo(x(i + 4), y(i + 5)); // filling closes each triangle; closing them by hand takes seconds on a gun's model
  }
  mask.g.fillStyle = '#fff';
  mask.g.fill();

  // the outline is the shape moved a little each way, with the shape itself cut out; then a faint fill
  for (const [dx, dy] of AROUND) out.g.drawImage(mask.canvas, dx * LINE * SHARP, dy * LINE * SHARP);
  out.g.globalCompositeOperation = 'destination-out';
  out.g.drawImage(mask.canvas, 0, 0);
  out.g.globalCompositeOperation = 'source-over';
  out.g.globalAlpha = FILL;
  out.g.drawImage(mask.canvas, 0, 0);
  return out.canvas;
}
