/** The name floating over the head of the player in the crosshair. */
import * as THREE from 'three';
import { HEIGHT } from '../../core/constants';
import type { PlayerSnapshot, Vec3 } from '../../core/types';

const OVER_HEAD_M = 0.25;
/** kept at least this far from the top of the screen, in pixels */
const TOP_PX = 40;
// small, so it does not cover the fight. The shadow is its own: the wider one of the screen blurs text this size
const STYLE = 'position:absolute;transform:translate(-50%,-100%);white-space:nowrap;padding:1px 5px;border-radius:2px;' +
  'background:rgba(10,15,20,.6);border-bottom:1px solid #ff3b2a;font-size:7px;letter-spacing:.04em;text-shadow:0 0 1px #000';

export const headSpot = (feet: Vec3, crouched: boolean, prone = false): Vec3 =>
  ({ x: feet.x, y: feet.y + (prone ? HEIGHT.prone : crouched ? HEIGHT.crouch : HEIGHT.stand) + OVER_HEAD_M, z: feet.z });

/** Where a place in the world shows on a screen of this size, or null when it is behind the eye. */
export function screenSpot(camera: THREE.Camera, place: Vec3, width: number, height: number): { x: number; y: number } | null {
  const p = new THREE.Vector3(place.x, place.y, place.z).project(camera);
  if (p.z > 1) return null;
  return { x: Math.round(((p.x + 1) / 2) * width), y: Math.max(TOP_PX, Math.round(((1 - p.y) / 2) * height)) };
}

export function createNameTag(layer: HTMLElement) {
  const tag = document.createElement('div');
  tag.id = 'nameTag';
  tag.style.cssText = STYLE;
  tag.hidden = true;
  layer.prepend(tag); // under the flash, the hurt glow and the scope, which cover it like the rest of the view

  /** call after the frame is drawn, so the camera is where the picture was taken from */
  return function show(player: PlayerSnapshot | null, camera: THREE.Camera): void {
    const spot = player && screenSpot(camera, headSpot(player.pos, player.crouched, player.prone), layer.clientWidth, layer.clientHeight);
    tag.hidden = !spot;
    if (!spot) return;
    tag.textContent = player.name; // another player's text: never as markup
    tag.style.left = `${spot.x}px`;
    tag.style.top = `${spot.y}px`;
  };
}
